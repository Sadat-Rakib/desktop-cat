"""Keyframed cat animation for the fitted tabby rig.

Each clip blends named key poses (stand, sit, crouch, sphinx...) over time, with
layered secondary motion (breathing, blinks, tail waves, ear twitches) and
reference-based gait cycles: a lateral-sequence walk and a rotary gallop.

Conventions (armature space, metres): +X forward, +Y the cat's left, +Z up.
Body "pitch" is nose-up positive. Yaw is positive toward the cat's left.
The head is posed in absolute terms: yaw 0 looks at the viewer (the source
model's turned head), yaw ~1.4 looks straight ahead along +X.
Feet are posed by the paw tip (toe) target plus a paw pitch, then solved with
two-bone IK, so planted paws stay put while the body moves above them.
"""
from math import cos, pi, sin, sqrt
from mathutils import Matrix, Quaternion, Vector
import bpy

FPS = 30
TAU = 2 * pi
FORWARD = 1.42          # head yaw that faces along +X
LEG_KEYS = {"FL": "Front.L", "FR": "Front.R", "HL": "Hind.L", "HR": "Hind.R"}

# Gait parameters. The app moves the window at stance speed = travel / (duty * duration).
WALK = dict(duration=.84, travel=.178, duty=.64)
RUN = dict(duration=.48, travel=.250, duty=.31)

# Clip lengths in seconds. Looping clips repeat their secondary cycles exactly.
CLIPS = {
    "Idle": 6.0, "Walk": WALK["duration"], "Run": RUN["duration"], "Turn": .7,
    "Jump": 1.25, "Land": .6, "Sit": 6.0, "SitDown": 1.2, "Stand": 1.0,
    "Lie": 3.6, "Sleep": 6.0, "Wake": 2.6, "Stretch": 3.6, "Yawn": 2.6,
    "Groom": 5.4, "Tail": 3.0, "Wave": 4.0, "Pet": 3.0, "Tilt": 2.0,
    "Happy": 3.0, "Eat": 6.0, "Drink": 5.0, "Play": 6.0, "PetSit": 3.0, "PetLie": 3.0,
}
LOOPS = {"Idle", "Walk", "Run", "Sit", "Sleep"}
BOWL = Vector((.262, -.010, 0))      # food/water bowl centre, under the crouched mouth


# ---------------------------------------------------------------- utilities
def clamp(v, a=0., b=1.):
    return a if v < a else b if v > b else v

def ss(t):
    t = clamp(t)
    return t * t * (3 - 2 * t)

def ramp(t, a, b):
    return ss((t - a) / (b - a))

def window(t, a, b, c, d):
    return ramp(t, a, b) * (1 - ramp(t, c, d))

def pulse(t, centre, width):
    """Smooth bump that peaks at 1 at centre."""
    x = (t - centre) / width
    return max(0., 1 - x * x) ** 2


NEUTRAL = dict(
    root_x=0., root_y=0., root_z=0., root_pitch=0., root_roll=0., root_yaw=0.,
    pelvis_pitch=0., pelvis_yaw=0., pelvis_roll=0.,
    spine_pitch=0., spine_yaw=0., spine_roll=0.,
    chest_pitch=0., chest_yaw=0., chest_roll=0.,
    neck_pitch=0., neck_yaw=0.,
    head_yaw=0., head_nod=0., head_roll=0.,
    jaw=0., tongue_out=0., tongue_curl=0., ear_back=0., ear_out=0., ear_L=0., ear_R=0., ear_turn_L=0., ear_turn_R=0., lid_L=0., lid_R=0.,
    tail_pitch=.05, tail_yaw=.12, tail_bend=.13, tail_sweep=.0, tail_tip=.55,
    tail_wave=0., tail_phase=0., toy_x=.30, toy_y=-.06, toy_z=.025,
)
for _k in LEG_KEYS:
    NEUTRAL.update({_k + "_turn": 0., _k + "_x": 0., _k + "_y": 0., _k + "_z": 0., _k + "_paw": 0., _k + "_toe": 0.})
    if _k[0] == "F":
        NEUTRAL.update({_k + "_sx": 0., _k + "_sz": 0.})


def pose(base=None, **changes):
    p = dict(NEUTRAL if base is None else base)
    for k, v in changes.items():
        if k not in NEUTRAL:
            raise KeyError(k)
        p[k] = v
    return p

def mix(a, b, w):
    return {k: a[k] + (b[k] - a[k]) * w for k in a}

def add(p, **deltas):
    p = dict(p)
    for k, v in deltas.items():
        p[k] += v
    return p

def legs(p, **per_leg):
    """legs(p, F=dict(x=..), H=dict(..), FL=dict(..)) sets channels for groups of legs."""
    p = dict(p)
    for group, values in per_leg.items():
        for k in LEG_KEYS:
            if k.startswith(group):
                for c, v in values.items():
                    # Setting both front paws at once puts them level; the rest pose has the left one ahead.
                    p[f"{k}_{c}"] = v + PAIR * .75 if (group, k, c) == ("F", "FL", "x") else v
    return p

# Delay (seconds) per channel group: the head and tail follow the body.
LAG = (("tail", .14), ("head", .06), ("neck", .04), ("ear", .08))

def seq(t, keys):
    """Blend through [(time, pose), ...] with eased segments and follow-through lag."""
    out = {}
    def at(time, channel):
        if time <= keys[0][0]:
            return keys[0][1][channel]
        for (t0, p0), (t1, p1) in zip(keys, keys[1:]):
            if time <= t1:
                return p0[channel] + (p1[channel] - p0[channel]) * ss((time - t0) / (t1 - t0))
        return keys[-1][1][channel]
    for channel in NEUTRAL:
        delay = next((d for prefix, d in LAG if channel.startswith(prefix)), 0)
        out[channel] = at(t - delay, channel)
    return out


# ---------------------------------------------------------------- key poses
# The source model was sculpted mid-step, its left front paw 7 cm ahead of the right. Offsets are measured from
# that rest pose, so these bring each toe tip under its own shoulder or hip; without them the cat limps when it
# walks and sits with staggered paws.
SQUARE = {"FR": -.005, "FL": -.074, "HR": -.048, "HL": -.050}
PAIR = SQUARE["FL"] - SQUARE["FR"]          # extra x that puts the left front paw level with the right

STAND = pose(head_nod=.06, neck_pitch=-.16, tail_pitch=-.95, tail_yaw=.10, tail_bend=.12, tail_tip=.75, FL_x=PAIR * .62, FL_y=-.006, FR_y=.004)

LOOK_AHEAD = dict(head_yaw=FORWARD, head_nod=.12)

SIT = legs(pose(
    root_x=-.020, root_z=-.134, root_pitch=.80,
    pelvis_pitch=-.10, spine_pitch=-.08, chest_pitch=-.14, neck_pitch=.06,
    head_nod=.06, tail_pitch=-.70, tail_yaw=.95, tail_bend=-.02, tail_sweep=.32, tail_tip=.18,
),  F=dict(x=-.106, z=0, paw=.10, sz=-.022), H=dict(x=.060, z=0, paw=.95))
SIT = legs(SIT, FL=dict(x=-.106 + PAIR, y=-.012), FR=dict(y=.012), HL=dict(y=.022), HR=dict(y=-.020))

HALF_SIT = legs(pose(
    root_x=-.012, root_z=-.080, root_pitch=.24, spine_pitch=.04, chest_pitch=.03,
    tail_pitch=-.70, tail_yaw=.5, tail_bend=.04, tail_sweep=.15, tail_tip=.25,
), FR=dict(x=-.022), FL=dict(x=-.022 + PAIR * .85), H=dict(x=.030, paw=.45))

# A cat eating or drinking from a bowl crouches: hind legs folded under with the hocks flat, chest held off the
# floor between bent front legs whose elbows point back and up, the shoulder blades standing above the back, and
# the neck reaching down to the bowl. (It does not lie on its belly with the elbows splayed.)
CROUCH = legs(pose(
    root_x=-.010, root_z=-.120, root_pitch=-.02, pelvis_pitch=.16, spine_pitch=-.04, chest_pitch=-.24,
    neck_pitch=-.94, neck_yaw=-.05, head_yaw=FORWARD - .05, head_nod=0.88,
    tail_pitch=-.25, tail_yaw=.55, tail_bend=-.02, tail_sweep=.16, tail_tip=.2,
), F=dict(x=.000, z=0, paw=.50, sz=.014), H=dict(x=.040, z=0, paw=1.05))
CROUCH = legs(CROUCH, FL=dict(x=PAIR * .8, y=.008), FR=dict(y=-.006), HL=dict(y=.018), HR=dict(y=-.016))

SPHINX = legs(pose(
    root_x=.008, root_z=-.138, root_pitch=.03, pelvis_pitch=.02, spine_pitch=.0, chest_pitch=.03,
    neck_pitch=.05, head_nod=.10,
    tail_pitch=-.85, tail_yaw=1.05, tail_bend=-.02, tail_sweep=.34, tail_tip=.12,
), F=dict(x=.004, z=0, paw=1.12, toe=0), H=dict(x=.070, z=0, paw=1.08))
SPHINX = legs(SPHINX, FL=dict(x=.004 + PAIR * .85, y=-.010), FR=dict(y=.008), HL=dict(y=.034), HR=dict(y=-.030))

# Asleep a cat curls: the back bends round to one side, the chin rests on the front paws and the tail closes the ring.
SLEEP = pose(SPHINX, root_z=-.144, pelvis_yaw=-.10, spine_yaw=-.30, chest_yaw=-.34, chest_pitch=-.12,
             neck_pitch=-1.80, neck_yaw=-.40, head_yaw=-.60, head_nod=.20, head_roll=.12,
             lid_L=1., lid_R=1., ear_back=.12, ear_out=.15, tail_sweep=.40, tail_yaw=1.25)
SLEEP = legs(SLEEP, FL=dict(x=PAIR * .85 - .040, y=-.150, turn=-.95), FR=dict(x=-.085, y=-.125, turn=-.95))
HEAD_UP = pose(SLEEP, neck_pitch=-.45, neck_yaw=-.20, head_yaw=-.15, head_nod=.02, head_roll=.05, lid_L=.1, lid_R=.1)

# The morning stretch: hips stay high over straight hind legs and shift back, the front legs reach far out along the
# floor, the chest sinks between them and the head comes up level over the forearms.
STRETCH_FRONT = legs(pose(
    root_x=-.045, root_z=.004, root_pitch=-.52, pelvis_pitch=.16, spine_pitch=-.12, chest_pitch=.03,
    neck_pitch=.26, head_yaw=1.05, head_nod=.02, ear_back=.15, tail_pitch=.10, tail_bend=.20, tail_tip=-.35,
), FR=dict(x=.150, z=0, paw=1.15, toe=0), FL=dict(x=.150 + PAIR * .8, z=0, paw=1.15, toe=0), H=dict(x=-.006, paw=.0))

STRETCH_BACK = legs(pose(
    root_x=.050, root_z=-.020, root_pitch=.12, pelvis_pitch=-.06, spine_pitch=-.06, chest_pitch=.06,
    neck_pitch=.10, head_yaw=1.0, head_nod=.0, tail_pitch=-.35, tail_bend=.12, tail_tip=.2,
), F=dict(x=.030), HL=dict(x=.0), HR=dict(x=-.130, z=.030, paw=.85))

# Washing, a cat still sits upright: only the upper back rounds and the head bows a little to meet the raised paw.
GROOM_SIT = pose(SIT, root_pitch=.84, spine_pitch=-.06, chest_pitch=-.16, neck_pitch=-.42, head_yaw=.70, head_nod=.48, head_roll=-.08)
LICK = Vector((.0, .0, .15))         # right front paw to the mouth in GROOM_SIT; measured on the rig in `animate`


# ---------------------------------------------------------------- secondary motion
def breathe(p, t, period, depth=1.):
    b = sin(TAU * t / period)
    return add(p, chest_pitch=.012 * depth * b, root_z=.0012 * depth * b, spine_pitch=.006 * depth * b)

def blink(p, t, times, length=.16):
    c = max((pulse(t, x, length / 2) for x in times), default=0)
    p = dict(p)
    p["lid_L"] = max(p["lid_L"], c)
    p["lid_R"] = max(p["lid_R"], c)
    return p

def tail_life(p, t, period, amount=1., phase=0.):
    w = TAU * t / period + phase
    return add(p, tail_wave=.10 * amount, tail_phase=w, tail_yaw=.06 * amount * sin(w))

def ear_listen(p, t, turns):
    """Each ear swivels on its own toward a sound and back, as a cat's ears do every few seconds: (side, start,
    hold, amount); positive turns the opening outward, negative forward and in."""
    for side, start, hold, amount in turns:
        p = add(p, **{"ear_turn_" + side: amount * window(t, start, start + .12, start + hold, start + hold + .25)})
    return p

def ear_twitch(p, t, times, side="R"):
    c = max((pulse(t, x, .09) for x in times), default=0)
    return add(p, **{"ear_" + side: .35 * c})


# ---------------------------------------------------------------- gaits
def foot_cycle(phase, travel, duty, lift, swing_curl, toe_off, reach):
    """Paw-tip x offset, height and paw pitch for one foot. phase 0 = touchdown."""
    phase %= 1
    if phase < duty:
        s = phase / duty
        x = travel * (.5 - s)
        paw = -toe_off * ramp(s, .62, 1.)           # heel rolls up before lift-off
        return x, 0., paw
    s = (phase - duty) / (1 - duty)
    x = travel * (ss(s) - .5)
    z = lift * sin(pi * min(1, s * 1.08)) ** 1.3
    paw = -toe_off * (1 - ramp(s, 0, .25)) - swing_curl * window(s, .05, .35, .55, .9) + reach * pulse(s, .88, .14)
    return x, z, paw

def walk(t):
    """A house cat strolling: standing tall on nearly straight legs, head carried a little above the back, steps
    about half a body long. (Muybridge's plate 716 gives the footfall order; its low, stalking carriage looked
    like creeping on a desktop.)"""
    g = WALK
    phase = t / g["duration"]
    p = pose(root_z=-.006, neck_pitch=-.20, head_yaw=FORWARD, head_nod=.12,
             tail_pitch=-.42, tail_yaw=.04, tail_bend=.12, tail_tip=.50)
    offsets = {"HR": 0., "FR": .22, "HL": .50, "FL": .72}     # lateral sequence: hind, then the front on that side
    for k, off in offsets.items():
        front = k[0] == "F"
        x, z, paw = foot_cycle(phase + off, g["travel"], g["duty"], .032 if front else .024,
                               1.15 if front else .55, .45 if front else .75, .20 if front else .10)
        p[k + "_x"] = SQUARE[k] + (.030 if front else -.002) + x
        p[k + "_y"] = (.013 if k[1] == "R" else -.013)        # paws land close to the midline
        p[k + "_z"] = z
        p[k + "_paw"] = paw + (0 if front else .16)
        if front:
            # The shoulder blade slides with the leg and rides up past the spine while it carries the weight.
            stance = 1 - min(1, abs(x) / (g["travel"] / 2)) if z == 0 else 0
            p[k + "_sx"] = .26 * x
            p[k + "_sz"] = .010 * stance - .004
    w = TAU * phase
    p = add(p, root_z=.003 * cos(2 * w + .6), root_roll=.020 * sin(w), root_pitch=.008 * sin(2 * w + .6),
            pelvis_yaw=.09 * cos(w), pelvis_roll=.05 * sin(w), spine_yaw=-.05 * cos(w), chest_yaw=-.07 * cos(w + .3),
            chest_roll=-.03 * sin(w + .4), neck_pitch=.020 * sin(2 * w), head_nod=-.010 * sin(2 * w + .5))
    p = add(p, tail_wave=.07, tail_phase=w, tail_yaw=.05 * sin(w + 1))
    return p

def run(t):
    """After Muybridge plates 717 and 720 (cat galloping): the body is a spring. The hinds land together in front of
    the front paws' last print with the back arched into a ball, then push off until the cat is one long stretched
    line in the air; the front paws land one after the other and it folds up again."""
    g = RUN
    phase = t / g["duration"]
    p = pose(root_z=-.026, neck_pitch=-.50, head_yaw=FORWARD, head_nod=.10,
             tail_pitch=.06, tail_yaw=.03, tail_bend=.05, tail_tip=.10)
    offsets = {"HL": 0., "HR": -.07, "FR": -.45, "FL": -.55}  # touchdown phase, negated
    for k, off in offsets.items():
        front = k[0] == "F"
        x, z, paw = foot_cycle(phase + off, g["travel"], g["duty"], .062 if front else .058,
                               1.45 if front else 1.0, .55 if front else .95, .35 if front else .15)
        p[k + "_x"] = SQUARE[k] + (.012 if front else .020) + x
        p[k + "_y"] = (.012 if k[1] == "R" else -.012)
        p[k + "_z"] = z
        p[k + "_paw"] = paw + (0 if front else .15)
        if front:
            p[k + "_sx"] = .28 * x
    w = TAU * phase
    flex = cos(w - TAU * .95)                 # +1 gathered as the hinds land, -1 stretched as they leave
    stretch = max(0, -flex)
    air = max(0, cos(w - TAU * .43)) ** 3 + .6 * max(0, cos(w - TAU * .92)) ** 4
    pitch = sin(w - TAU * .02)                # front up while the hinds push, down as the front paws land
    p = add(p, root_z=.020 * air - .012 * max(0, flex), root_pitch=.07 * pitch - .20 * flex,
            pelvis_pitch=.50 * flex, spine_pitch=-.30 * flex, chest_pitch=-.10 * flex - .04 * pitch,
            neck_pitch=-.10 * stretch, head_nod=-.03 * pitch)
    p = add(p, tail_wave=.06, tail_phase=w, tail_pitch=.16 * sin(w - 1.2))
    return p


# ---------------------------------------------------------------- clips
def clip_pose(name, t):
    d = CLIPS[name]
    u = t / d
    if name == "Idle":
        p = pose(STAND)
        shift = sin(TAU * t / 6)
        p = add(p, root_y=.003 * shift, root_roll=.012 * shift, head_yaw=.18 * sin(TAU * t / 6 + 1.2),
                head_nod=.04 * sin(TAU * t / 3), head_roll=.05 * sin(TAU * t / 6 + 2))
        p = add(p, head_yaw=.55 * window(t, 2.2, 2.6, 3.4, 3.8))           # glance ahead
        p = breathe(p, t, 2.0)
        p = blink(p, t, [1.1, 4.3])
        p = tail_life(p, t, 6, 1.)
        p = add(p, tail_tip=.25 * pulse(t, 4.9, .25))
        p = ear_listen(p, t, [("R", .6, 1.1, .55), ("L", 2.3, .9, .45), ("L", 4.2, .6, -.25), ("R", 4.5, .8, .35)])
        return ear_twitch(p, t, [3.1])
    if name == "Walk":
        return walk(t)
    if name == "Run":
        return run(t)
    if name == "Turn":
        p = pose(STAND, root_z=-.008, **LOOK_AHEAD)
        p = add(p, spine_yaw=.10 * sin(pi * u), chest_yaw=.14 * sin(pi * u), pelvis_yaw=-.05 * sin(pi * u))
        for k, centre in (("FR", .25), ("FL", .55), ("HR", .45), ("HL", .75)):
            lift = pulse(u, centre, .18)
            p[k + "_z"] += (.030 if k[0] == "F" else .022) * lift
            p[k + "_paw"] -= (.8 if k[0] == "F" else .3) * lift
        return p
    if name == "Jump":
        # Crouch and load the hind legs, wiggle, explode upward with the hinds, tuck the front paws, reach down to land.
        load = legs(pose(STAND, root_z=-.065, root_pitch=-.03, pelvis_pitch=.04, neck_pitch=.06, head_yaw=FORWARD - .1,
                         head_nod=-.18, ear_back=-.12, tail_pitch=-.25, tail_bend=.06, tail_tip=.2),
                    F=dict(x=.008, paw=.35), H=dict(x=.025, paw=.62))
        push = legs(pose(STAND, root_z=.030, root_pitch=.28, chest_pitch=.06, spine_pitch=.05, head_yaw=FORWARD,
                         head_nod=-.20, tail_pitch=-.2, tail_bend=.05, tail_tip=.1),
                    F=dict(x=.040, z=.055, paw=-1.0, toe=-.6), H=dict(x=-.030, z=0, paw=-.75, toe=0))
        air = legs(pose(STAND, root_z=.115, root_pitch=.06, spine_pitch=-.04, head_yaw=FORWARD, head_nod=.05,
                        tail_pitch=.15, tail_bend=.05, tail_tip=.15, ear_back=.1),
                   F=dict(x=-.010, z=.185, paw=-1.5, toe=-.5), H=dict(x=-.060, z=.095, paw=-.7, toe=-.6))
        reach = legs(pose(STAND, root_z=.050, root_pitch=-.18, head_yaw=FORWARD, head_nod=.30, tail_pitch=.35, tail_bend=.06, tail_tip=.3),
                     F=dict(x=.045, z=.012, paw=.15, toe=0), H=dict(x=-.015, z=.065, paw=-.5, toe=-.3))
        p = seq(t, [(0, STAND), (.38, load), (.66, load), (.78, push), (.98, air), (1.25, reach)])
        wig = window(t, .36, .42, .60, .66)
        return add(p, pelvis_yaw=.09 * wig * sin(TAU * t * 3), root_y=.004 * wig * sin(TAU * t * 3),
                   tail_tip=.3 * wig * sin(TAU * t * 3))
    if name == "Land":
        reach = legs(pose(STAND, root_z=.050, root_pitch=-.18, head_yaw=FORWARD, head_nod=.30, tail_pitch=.35, tail_bend=.06, tail_tip=.3),
                     F=dict(x=.045, z=.012, paw=.15, toe=0), H=dict(x=-.015, z=.065, paw=-.5, toe=-.3))
        front_down = legs(pose(STAND, root_z=-.010, root_pitch=-.20, head_yaw=FORWARD, head_nod=.25, tail_pitch=.35, tail_bend=.06, tail_tip=.3),
                          F=dict(x=.040, z=0, paw=.25), H=dict(x=.000, z=.030, paw=-.3))
        absorb = legs(pose(STAND, root_z=-.050, root_pitch=.02, head_yaw=1.0, head_nod=.15, tail_pitch=.0, tail_bend=.08, tail_tip=.4),
                      F=dict(x=.022, paw=.35), H=dict(x=.022, paw=.62))
        return seq(t, [(0, reach), (.12, front_down), (.30, absorb), (.6, STAND)])
    if name == "Sit":
        p = breathe(pose(SIT), t, 2.0)
        p = add(p, head_yaw=.20 * window(t, 1.6, 2.0, 2.8, 3.3) - .12 * window(t, 4.0, 4.3, 4.9, 5.3),
                head_nod=.04 * sin(TAU * t / 3))
        p = blink(p, t, [.9, 3.6, 3.85])
        p = add(p, tail_tip=.30 * pulse(t, 2.4, .2) + .25 * pulse(t, 5.1, .2), tail_yaw=.04 * sin(TAU * t / 6))
        p = ear_listen(p, t, [("L", .4, 1.0, .50), ("R", 1.9, 1.3, .45), ("R", 3.9, .5, -.2), ("L", 4.9, .6, .35)])
        return ear_twitch(p, t, [4.6], "L")
    if name == "SitDown":
        return seq(t, [(0, STAND), (.50, HALF_SIT), (1.2, SIT)])
    if name == "Stand":
        lean = legs(pose(SIT, root_x=.006, root_z=-.11, root_pitch=.38), F=dict(x=-.035), H=dict(x=.045, paw=.75))
        return seq(t, [(0, SIT), (.35, lean), (1.0, STAND)])
    if name == "Lie":
        reach = legs(pose(HALF_SIT, root_z=-.120, root_pitch=.10, root_x=.012),
                     F=dict(x=.060, z=.0, paw=.4), H=dict(x=.055, paw=.85))
        return seq(t, [(0, STAND), (.6, HALF_SIT), (1.3, reach), (2.1, SPHINX), (2.5, SPHINX), (3.6, SLEEP)])
    if name == "Sleep":
        p = breathe(pose(SLEEP), t, 3.0, 1.8)
        p = add(p, ear_R=.25 * pulse(t, 2.2, .08), tail_tip=.15 * pulse(t, 4.4, .3))
        p = ear_listen(p, t, [("L", 3.3, .7, .35)])       # an ear still turns to a sound while asleep
        return p
    if name == "Wake":
        # Head up first, then the body uncurls, then the cat gets to its feet.
        p = seq(t, [(0, SLEEP), (.6, HEAD_UP), (.9, HEAD_UP), (1.6, SPHINX), (2.6, STAND)])
        return blink(p, t, [.7])
    if name == "Stretch":
        p = seq(t, [(0, STAND), (.7, STRETCH_FRONT), (1.5, STRETCH_FRONT), (2.1, STRETCH_BACK),
                    (2.8, STRETCH_BACK), (3.6, STAND)])
        p = add(p, lid_L=.6 * window(t, .8, 1.0, 1.4, 1.6),
                lid_R=.6 * window(t, .8, 1.0, 1.4, 1.6))
        return p
    if name == "Yawn":
        # Head lifts, eyes squeeze shut, ears fold back, mouth opens wide with the tongue curled, then a lick of the lips.
        up = pose(STAND, neck_pitch=.22, head_nod=-.48, head_roll=.06, ear_back=.55, ear_out=.25,
                  lid_L=1., lid_R=1., jaw=.50, tongue_out=.05, tongue_curl=.12)   # lying in the floor of the mouth, tip just raised
        p = seq(t, [(0, STAND), (.5, pose(up, jaw=.20, lid_L=.5, lid_R=.5)), (1.0, up), (1.6, up),
                    (2.0, pose(STAND, head_nod=.08, jaw=.06, tongue_out=.55, tongue_curl=.2)), (2.6, STAND)])
        return add(p, jaw=.03 * sin(TAU * t * 2.2) * window(t, 1.0, 1.1, 1.5, 1.6),
                   head_roll=.05 * window(t, 1.0, 1.2, 1.5, 1.7) * sin(TAU * t * 1.5))
    if name == "Groom":
        # Sit, lift a paw to the mouth and lick it with the tongue, wipe it over the face, lick again, stand.
        # The licked paw hangs from a raised wrist, flexed so the pads face the mouth.
        lick = legs(pose(GROOM_SIT, lid_L=.45, lid_R=.45),
                    FR=dict(x=LICK.x, y=LICK.y, z=LICK.z, paw=-.35, toe=-1.0))
        wipe = legs(pose(GROOM_SIT, head_nod=.50, head_roll=-.30, lid_R=.9, lid_L=.6),
                    FR=dict(x=LICK.x - .006, y=LICK.y - .018, z=LICK.z + .034, paw=-.35, toe=-1.0))
        p = seq(t, [(0, STAND), (.5, HALF_SIT), (1.0, SIT), (1.5, lick), (2.8, lick), (3.2, wipe), (3.55, lick),
                    (3.95, lick), (4.4, SIT), (4.8, HALF_SIT), (5.4, STAND)])
        # The mouth opens and the tongue comes out only while the paw is at the mouth.
        licking = window(t, 1.45, 1.6, 2.7, 2.85) + window(t, 3.5, 3.62, 3.82, 3.95)
        stroke = sin(TAU * t * 1.7)
        p = add(p, jaw=.16 * licking, tongue_out=.9 * licking, tongue_curl=.25 * licking)
        p = add(p, head_nod=.07 * licking * stroke, tongue_out=.25 * licking * stroke,
                tongue_curl=.20 * licking * stroke, FR_z=.006 * licking * sin(TAU * t * 1.7 + 1))
        swipe = window(t, 2.9, 3.0, 3.5, 3.6)
        return add(p, FR_z=.020 * swipe * sin(TAU * (t - 2.9) * 1.6), FR_x=.012 * swipe * sin(TAU * (t - 2.9) * 1.6),
                   head_roll=-.10 * swipe * sin(TAU * (t - 2.9) * 1.6))
    if name == "Tail":
        up = pose(STAND, tail_pitch=-.20, tail_bend=.30, tail_tip=-.55, head_yaw=.25)
        p = seq(t, [(0, STAND), (.5, up), (2.5, up), (3.0, STAND)])
        swish = window(t, .5, .8, 2.2, 2.6)
        return add(p, tail_wave=.28 * swish, tail_phase=TAU * t * 1.2, tail_yaw=.25 * swish * sin(TAU * t * .9))
    if name == "Wave":
        # A cat waves sitting down: it settles its weight on one front leg, lifts the other paw to chest height
        # and pats the air with a loose wrist.
        lean = pose(SIT, root_y=.006, root_roll=-.04, root_z=SIT["root_z"] + .000, head_yaw=.55, head_nod=.02, head_roll=.08)
        raised = legs(lean, FR=dict(x=.030, z=.165, y=-.020, paw=-.15, toe=-.25))
        p = seq(t, [(0, STAND), (.45, HALF_SIT), (.9, lean), (1.25, raised), (2.65, raised), (3.0, lean),
                    (3.4, HALF_SIT), (4.0, STAND)])
        waving = window(t, 1.2, 1.35, 2.5, 2.65)
        beat = .5 + .5 * sin(TAU * (t - 1.2) * 1.9)
        return add(p, FR_paw=-.60 * waving * beat, FR_z=-.022 * waving * beat, FR_x=.012 * waving * beat)
    if name in ("PetSit", "PetLie"):
        # Stroked while sitting or lying: the cat stays put, lifts its head into the hand, rubs its cheek
        # side to side with half-closed eyes and slow-blinks. Ends exactly where it started.
        base = SIT if name == "PetSit" else HEAD_UP
        rest_pose = SIT if name == "PetSit" else SLEEP        # a sleeping cat lifts its head from where it lay
        lean = pose(base, neck_pitch=base["neck_pitch"] + .18, head_nod=base["head_nod"] - .28,
                    head_roll=base["head_roll"] + .10, lid_L=.55, lid_R=.55, ear_out=.22, ear_back=.08)
        p = seq(t, [(0, rest_pose), (.8, lean), (2.3, lean), (3.0, rest_pose)])
        rub = window(t, .6, .9, 2.1, 2.4)
        r = sin(TAU * (t - .6) * .55)
        p = add(p, head_yaw=.22 * rub * r, head_roll=.20 * rub * r, neck_yaw=.10 * rub * r)
        slow = window(t, 1.2, 1.45, 1.9, 2.15)
        p = add(p, lid_L=.40 * slow, lid_R=.40 * slow)
        return add(p, tail_wave=.03 * window(t, .6, 1.0, 2.2, 2.6), tail_phase=TAU * t * .6)
    if name == "Pet":
        # Affection, the way real cats take a stroke: feet stay planted, the head pushes up into the hand,
        # then slow cheek rubs side to side with half-closed eyes, ears relaxed, and the tail lifting in a
        # soft curve, swaying slowly. Nothing fast, nothing leaves the ground.
        lean = pose(STAND, root_x=.006, root_pitch=-.03, spine_pitch=.03, chest_pitch=.02,
                    neck_pitch=.20, head_nod=-.30, head_roll=.10, lid_L=.55, lid_R=.55,
                    ear_out=.22, ear_back=.08, tail_pitch=-.30, tail_bend=.30, tail_sweep=.0, tail_tip=-.55)
        p = seq(t, [(0, STAND), (.8, lean), (2.4, lean), (3.0, STAND)])
        rub = window(t, .6, .9, 2.1, 2.4)
        r = sin(TAU * (t - .6) * .55)                      # one slow rub to each side over ~1.8 s
        p = add(p, head_yaw=.22 * rub * r, head_roll=.20 * rub * r, neck_yaw=.10 * rub * r,
                root_y=-.004 * rub * r, root_roll=.025 * rub * r, chest_pitch=.015 * rub * abs(r))
        slow = window(t, 1.2, 1.45, 1.9, 2.15)             # the slow blink of a content cat
        p = add(p, lid_L=.40 * slow, lid_R=.40 * slow)
        return add(p, tail_wave=.035 * window(t, .6, 1.0, 2.2, 2.6), tail_phase=TAU * t * .7)
    if name == "Tilt":
        tilt = pose(STAND, head_roll=.42, head_yaw=-.08, head_nod=-.06, ear_back=-.12, neck_pitch=.06)
        return seq(t, [(0, STAND), (.35, tilt), (1.4, tilt), (2.0, STAND)])
    if name == "Happy":
        # Content after a stroke: tail raised in a soft question mark, a slow blink, a gentle head-bunt into
        # the air and a lazy tail-tip sway. Paws stay on the floor.
        glad = pose(STAND, tail_pitch=-.10, tail_bend=.32, tail_tip=-.75, head_nod=-.12, neck_pitch=.06,
                    ear_out=.12, spine_pitch=.02, lid_L=.25, lid_R=.25)
        p = seq(t, [(0, STAND), (.5, glad), (2.4, glad), (3.0, STAND)])
        bunt = window(t, .7, 1.0, 1.4, 1.7)
        p = add(p, head_nod=-.10 * bunt, head_roll=.15 * bunt, neck_pitch=.06 * bunt)
        slow = window(t, 1.6, 1.85, 2.2, 2.45)
        p = add(p, lid_L=.65 * slow, lid_R=.65 * slow)
        return add(p, tail_wave=.04 * window(t, .5, .9, 2.3, 2.7), tail_phase=TAU * t * .6)
    if name == "Eat":
        # Crouched over the bowl: pick up food, lift and tilt the head to chew on the side, lick the lips.
        p = seq(t, [(0, STAND), (.7, CROUCH), (5.2, CROUCH), (6.0, STAND)])
        eating = window(t, .8, 1.0, 5.0, 5.2)
        bite = window(t, .9, 1.1, 1.9, 2.1) + window(t, 3.4, 3.6, 3.9, 4.1)       # mouth in the bowl
        chew = window(t, 2.1, 2.3, 3.2, 3.4) + window(t, 4.1, 4.3, 4.8, 5.0)      # head up, chewing sideways
        c = sin(TAU * t * 2.8)
        lip = window(t, 5.0, 5.15, 5.45, 5.6)
        up = max(chew, lip)
        p = add(p, neck_pitch=.60 * up, head_nod=-.55 * up, head_roll=.32 * chew,
                jaw=bite * (.10 + .08 * max(0, c)) + chew * (.07 + .07 * c), head_yaw=.02 * eating * c,
                tongue_out=.35 * bite * max(0, sin(TAU * t * 2.8 + 1)))
        p = add(p, tongue_out=.75 * lip, jaw=.10 * lip, tongue_curl=-.3 * lip)
        p = blink(p, t, [3.0])
        return add(p, tail_tip=.3 * pulse(t, 2.8, .3), ear_out=.1 * eating)
    if name == "Drink":
        # Lapping: the tongue flicks out, curls its tip under to touch the water and pulls back up, four times a second.
        sip = pose(CROUCH, neck_pitch=-.97, head_nod=.94)   # muzzle just above the water
        p = seq(t, [(0, STAND), (.7, sip), (4.3, sip), (5.0, STAND)])
        lap = window(t, .8, .9, 4.1, 4.3)
        w = TAU * t * 4
        p = add(p, head_nod=.02 * lap * sin(w + .6), neck_pitch=.015 * lap * sin(w - .5),
                jaw=lap * (.12 + .06 * sin(w)), tongue_out=lap * (1.10 + .40 * sin(w)), tongue_curl=lap * (.55 + .40 * sin(w + 1)))
        p = blink(p, t, [2.4])
        lip = window(t, 4.3, 4.45, 4.7, 4.85)
        return add(p, tail_tip=.3 * pulse(t, 3.1, .3), tongue_out=.7 * lip, jaw=.08 * lip)
    if name == "Play":
        # Sink into a crouch and watch the ball, sway the hips once or twice, hop forward onto it, then bat it about
        # with one soft paw at a time. Every move eases in and out: nothing shorter than about a third of a second.
        watch = legs(pose(CROUCH, root_z=-.078, neck_pitch=-.42, head_nod=.42, ear_out=-.05, ear_back=-.1,
                          tail_pitch=-.55, tail_yaw=.15, tail_bend=.10, tail_sweep=.03, tail_tip=.35),
                     F=dict(x=-.004, paw=.42))
        hop = legs(pose(STAND, root_x=.030, root_z=.006, root_pitch=.04, neck_pitch=-.25, head_yaw=FORWARD, head_nod=.40,
                        tail_pitch=-.45, tail_yaw=.05, tail_bend=.12), F=dict(x=.050, z=.040, paw=-.5), H=dict(x=.020, z=.0))
        over = legs(pose(CROUCH, root_x=.036, root_z=-.072, root_pitch=.03, chest_pitch=-.12, neck_pitch=-.50, head_nod=.55,
                         head_yaw=FORWARD - .15, tail_pitch=-.60, tail_yaw=.25, tail_bend=.12, tail_sweep=.05, tail_tip=.4),
                    F=dict(x=.040, paw=.45), H=dict(x=.066, paw=.95))
        p = seq(t, [(0, STAND), (.8, watch), (1.7, watch), (2.05, hop), (2.45, over), (5.0, over), (6.0, STAND)])
        sway = window(t, .85, 1.05, 1.5, 1.7)
        p = add(p, pelvis_yaw=.05 * sway * sin(TAU * t * 1.9), root_y=.003 * sway * sin(TAU * t * 1.9))
        p = add(p, tail_wave=.10 * window(t, .5, 1.0, 4.9, 5.6), tail_phase=TAU * t * .55)
        # Each pat: lift the paw, reach out, lower it onto the ball. The other paws stay planted.
        for leg, at, side in (("FR", 2.95, -1), ("FL", 3.75, 1), ("FR", 4.55, -1)):
            lift, reach = pulse(t, at, .36), pulse(t, at + .08, .30)
            p = add(p, **{leg + "_z": .052 * lift, leg + "_x": .046 * reach, leg + "_y": .008 * side * lift,
                          leg + "_paw": -.75 * lift, "head_nod": .05 * reach, "head_roll": .05 * side * lift,
                          "root_x": .004 * reach})
        # The ball rolls away from each pat and drifts back.
        bx = .30 - .01 * ramp(t, 1.9, 2.4) + .040 * ramp(t, 3.08, 3.45) - .034 * ramp(t, 3.88, 4.25) + .036 * ramp(t, 4.68, 5.1)
        by = -.035 + .018 * ramp(t, 3.08, 3.45) - .030 * ramp(t, 3.88, 4.25) + .018 * ramp(t, 4.68, 5.1)
        p.update(toy_x=bx, toy_y=by, toy_z=.025)
        return p
    raise KeyError(name)


# ---------------------------------------------------------------- rig evaluation
def R(axis, angle):
    return Matrix.Rotation(angle, 3, axis)

def about(point, rotation3, matrix):
    return Matrix.Translation(point) @ rotation3.to_4x4() @ Matrix.Translation(-point) @ matrix

def point_bone(base, direction):
    origin = base.translation.copy()
    delta = (base.to_3x3() @ Vector((0, 1, 0))).rotation_difference(direction)
    return Matrix.Translation(origin) @ delta.to_matrix().to_4x4() @ Matrix.Translation(-origin) @ base


class Rig:
    def __init__(self, rig, rest, parents, legs_def):
        self.rig, self.rest, self.parents, self.legs = rig, rest, parents, legs_def
        bones = rig.pose.bones
        self.order = list(rest)
        self.rest_m = {n: bones[n].bone.matrix_local.copy() for n in self.order}
        self.rel = {n: self.rest_m[p].inverted() @ self.rest_m[n] if p else self.rest_m[n].copy()
                    for n, p in parents.items()}
        self.tail = [n for n in self.order if n.startswith("Tail")]

    def delta(self, matrices, name):
        return matrices[name].to_3x3() @ self.rest_m[name].to_3x3().inverted()

    def evaluate(self, p):
        I = Matrix.Identity(4)
        M = {}
        for name in self.order:
            parent = self.parents[name]
            base = (M[parent] if parent else I) @ self.rel[name]
            if name == "Root":
                pivot = Vector((-.192, 0, .20))              # between the hips
                rot = R("Z", p["root_yaw"]) @ R("X", p["root_roll"]) @ R("Y", -p["root_pitch"])
                M[name] = Matrix.Translation((p["root_x"], p["root_y"], p["root_z"])) @ about(pivot, rot, base)
            elif name in ("Pelvis", "Spine", "Chest", "Neck"):
                key = name.lower()
                yaw = p.get(key + "_yaw", 0)
                local = R("Z", yaw) @ R("Y", -p[key + "_pitch"]) @ R("X", p.get(key + "_roll", 0))
                if name == "Neck":
                    # The neck twists along with most of the head's turn, about its own length, before it bends.
                    # Turned after bending, a lowered neck swung out sideways and the throat folded inside out.
                    local = local @ R("Z", .70 * p["head_yaw"])
                D = self.delta(M, parent)
                M[name] = about(base.translation, D @ local @ D.inverted(), base)
            elif name == "Head":
                absolute = R("Z", p["head_yaw"]) @ R("X", p["head_nod"]) @ R("Y", p["head_roll"])
                M[name] = Matrix.Translation(base.translation) @ (absolute @ self.rest_m[name].to_3x3()).to_4x4()
            elif name == "Tongue":
                # Slides out along its own axis, lengthens, and curls its tip down.
                out = clamp(p["tongue_out"], 0, 1.5)
                # With the jaw open and the tongue in, it settles back and up in the lower jaw, clear of the chin skin.
                settle = clamp(p["jaw"] / .3) * clamp(1 - out / .3)
                local = Matrix.Translation((0, .019 * out - .003 * settle, -.0015 * out)) @ R("X", -p["tongue_curl"]).to_4x4()                     @ Matrix.Diagonal((1, 1 + .25 * out, 1, 1))
                M[name] = base @ local
            elif name in ("Jaw", "Ear.L", "Ear.R"):
                D = self.delta(M, "Head")
                if name == "Jaw":
                    local = R("X", p["jaw"])
                else:
                    side = 1 if name == "Ear.L" else -1
                    local = R("X", -(p["ear_back"] + p["ear_" + name[-1]])) @ R("Y", side * (p["ear_out"] + p["ear_turn_" + name[-1]]))
                M[name] = about(base.translation, D @ local @ D.inverted(), base)
            elif name.startswith("Fang."):
                # Teeth retract into the gum with the jaw closed: fully collapsed, so no specks show.
                show = clamp((p["jaw"] - .06) / .16)
                show = max(show, 1e-4)
                M[name] = base @ Matrix.Diagonal((show ** .5, show, show ** .5, 1))
            elif name.startswith("Lid."):
                close = .92 * clamp(p["lid_" + name[-1]])
                M[name] = base @ Matrix.Diagonal((1, 1 - close, 1, 1))
            elif name in self.tail:
                M[name] = point_bone(base, self.tail_direction(p, self.tail.index(name), base.translation))
            elif name in ("Toy", "Bowl"):
                spot = Vector((p["toy_x"], p["toy_y"], p["toy_z"])) if name == "Toy" else BOWL
                M[name] = Matrix.Translation(spot) @ self.rest_m[name]
            else:
                M[name] = base
        for key, label in LEG_KEYS.items():
            self.solve_leg(M, p, key, label)
        return M

    def tail_direction(self, p, i, start):
        a, b = self.rest[self.tail[i]]
        i = i * 6 / len(self.tail)                  # poses count in sixths of the tail, however many joints it has
        pitch = p["tail_pitch"] + i * p["tail_bend"] + p["tail_tip"] * max(0, i - 2.5) / 2.5
        yaw = p["tail_yaw"] + i * p["tail_sweep"] + p["tail_wave"] * (1 + .35 * i) * sin(p["tail_phase"] - .7 * i)
        d = R("Z", yaw) @ Vector((-cos(pitch), 0, sin(pitch)))
        length = (b - a).length
        floor = .014
        if start.z + d.z * length < floor:          # rest the tail on the ground
            dz = (floor - start.z) / length
            flat = Vector((d.x, d.y, 0))
            flat.normalize()
            d = flat * sqrt(max(0, 1 - dz * dz)) + Vector((0, 0, dz))
        return d

    def solve_leg(self, M, p, key, label):
        """Toe tip target -> toes (flat unless _toe) -> metatarsus (_paw pitch) -> two-bone IK to the ankle."""
        hip, knee, ankle, ball, tip, parent = self.legs[label]
        upper, lower, paw, toe = (label + part for part in ("Upper", "Lower", "Paw", "Toe"))
        hip, knee, ankle, ball, tip = (Vector(v) for v in (hip, knee, ankle, ball, tip))
        target_tip = tip + Vector((p[key + "_x"], p[key + "_y"], p[key + "_z"]))
        target_tip.z = max(target_tip.z, tip.z)
        lifted = clamp(p[key + "_z"] / .025)
        heading = R("Z", p[key + "_turn"])          # which way the paw points on the floor
        toe_dir = heading @ R("Y", -(p[key + "_toe"] + lifted * p[key + "_paw"])) @ (tip - ball)
        target_ball = target_tip - toe_dir
        target_ball.z = max(target_ball.z, .012)
        paw_dir = heading @ R("Y", -p[key + "_paw"]) @ (ball - ankle)
        target = target_ball - paw_dir
        target.z = max(target.z, .016)

        base = M[parent] @ self.rel[upper]
        if key[0] == "F":
            base = Matrix.Translation((p[key + "_sx"], 0, p[key + "_sz"])) @ base
        start = base.translation.copy()
        a, b = (knee - hip).length, (ankle - knee).length
        line = ankle - hip
        bend = knee - hip - line * (knee - hip).dot(line) / line.length_squared
        bend = self.delta(M, parent) @ bend
        raised = clamp((p[key + "_z"] - .04) / .06) if key[0] == "F" else 0
        if raised > 0:
            # A paw raised high (to the mouth, or waving) keeps its elbow down by the chest, a little out from
            # the body, as a cat's does: the rest bend plane would swing the elbow out sideways.
            outward = 1 if label.endswith(".L") else -1
            bend = bend.normalized().lerp(Vector((0, .35 * outward, -1)).normalized(), raised)
        to = target - start
        direction = to.normalized()
        reach = clamp(to.length, abs(a - b) + .0005, a + b - .0005)
        side = bend - direction * bend.dot(direction)
        if side.length < 1e-6:
            side = direction.orthogonal()
        along = (a * a - b * b + reach * reach) / (2 * reach)
        height = sqrt(max(0, a * a - along * along))
        side = side.normalized()
        corner = start + direction * along + side * height
        if corner.z < .022:
            # Elbow or knee would go through the floor: swing the bend plane outward around the limb axis.
            outward = 1 if label.endswith(".L") else -1
            best, score = corner, corner.z
            for step in range(1, 25):
                for sign in (1, -1):
                    turned = Quaternion(direction, sign * step * .07) @ side
                    trial = start + direction * along + turned * height
                    value = min(trial.z, .022) + .002 * outward * (trial.y - start.y)
                    if value > score:
                        best, score = trial, value
                if best.z >= .022:
                    break
            corner = best
        end = start + direction * reach
        M[upper] = point_bone(base, corner - start)
        M[lower] = point_bone(M[upper] @ self.rel[lower], end - corner)
        M[paw] = point_bone(M[lower] @ self.rel[paw], target_ball - end)
        M[toe] = point_bone(M[paw] @ self.rel[toe], target_tip - target_ball)


# ---------------------------------------------------------------- helper bones and baking
def ensure_helper_bones(rig):
    """Non-deforming nodes the app attaches its toy ball and bowl to."""
    if all(n in rig.data.bones for n in ("Toy", "Bowl")):
        return
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for name in ("Toy", "Bowl"):
        if name not in rig.data.edit_bones:
            b = rig.data.edit_bones.new(name)
            b.head, b.tail = (0, 0, 0), (0, 0, .04)
            b.use_deform = False
    bpy.ops.object.mode_set(mode="OBJECT")


def measure_lick(model):
    """Where the right front paw has to go for its toes to touch the lips of a washing cat."""
    global LICK
    M = model.evaluate(GROOM_SIT)
    a, b = model.rest["Jaw"]
    mouth = M["Jaw"] @ Vector((0, (b - a).length, 0))
    out = (M["Head"].to_3x3() @ model.rest_m["Head"].to_3x3().inverted()) @ Vector((0, -1, 0))   # out of the mouth
    LICK = mouth + out * .014 + Vector((0, 0, -.010)) - Vector(model.legs["Front.R"][4])
    print("Lick", tuple(round(v, 3) for v in LICK), flush=True)


def animate(rig, rest, parents, legs_def, scene):
    ensure_helper_bones(rig)
    for name in ("Toy", "Bowl"):
        if name not in rest:
            bone = rig.data.bones[name]
            rest[name] = (bone.head_local.copy(), bone.tail_local.copy())
            parents[name] = None
    scene.render.fps = FPS
    model = Rig(rig, rest, parents, legs_def)
    # Put the bowl where the chin actually is while eating, so the mouth meets the food.
    global BOWL
    M = model.evaluate(clip_pose("Eat", 1.5))
    jaw_len = (rest["Jaw"][1] - rest["Jaw"][0]).length
    chin = M["Jaw"] @ Vector((0, jaw_len, 0))
    BOWL = Vector((chin.x + .012, chin.y, 0))
    measure_lick(model)
    print("Chin while eating", tuple(round(v, 3) for v in chin), flush=True)
    bones =[rig.pose.bones[n] for n in model.order]
    animation = rig.animation_data_create()
    rig["animation_source"] = "Keyframed key poses with gait cycles and two-bone paw IK (scripts/blender/animate_cat.py)."
    rig["source_forward"] = "+X"
    I = Matrix.Identity(4)
    for clip, duration in CLIPS.items():
        action = bpy.data.actions.new(clip)
        action.use_fake_user = True
        animation.action = action
        frames = max(2, round(duration * FPS))
        keys = sorted({*range(1, frames + 2), frames + 1})
        for index in keys:
            t = (index - 1) / FPS
            if clip in LOOPS:
                t %= duration
            M = model.evaluate(clip_pose(clip, min(t, duration)))
            for bone in bones:
                parent = parents[bone.name]
                pose_base = (M[parent] if parent else I) @ model.rel[bone.name]
                loc, rot, scale = (pose_base.inverted() @ M[bone.name]).decompose()
                if bone.rotation_quaternion.dot(rot) < 0:
                    rot.negate()
                bone.location = loc
                bone.rotation_mode = "QUATERNION"
                bone.rotation_quaternion = rot
                bone.scale = scale
                bone.keyframe_insert("location", frame=index, group=bone.name)
                bone.keyframe_insert("rotation_quaternion", frame=index, group=bone.name)
                if bone.name.startswith(("Lid.", "Fang.", "Tongue")):          # bones that also scale
                    bone.keyframe_insert("scale", frame=index, group=bone.name)
        print("Generated", clip, frames + 1, flush=True)
        animation.action = None
    scene.frame_set(1)
    return {
        "clips": {name: round(d * 1000) for name, d in CLIPS.items()},
        "loops": sorted(LOOPS),
        "walkSpeed": WALK["travel"] / (WALK["duty"] * WALK["duration"]),
        "runSpeed": RUN["travel"] / (RUN["duty"] * RUN["duration"]),
        "bowl": list(BOWL),
    }
