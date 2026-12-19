# node-red-contrib-countdown-3000

**Version 2.0.0** · A countdown timer node for Node-RED with start, stop, pause, preload and live adjustment of the remaining time.

![Countdown-3000 in a basic flow](images/flow-basic.png)


Based on [node-red-contrib-countdown-2](https://github.com/marc-gist/node-red-contrib-countdown) by Marc, with bug fixes and enhancements by linker3000 (Nigel Kendrick). MIT licence. Provided as is, with no warranty: use at your own risk and test it for your own use case (see [Disclaimer](#disclaimer)).

---

## What's new in 2.x

| Area | Change | GitHub issue |
|---|---|---|
| Timing accuracy | The countdown now measures elapsed time with Node.js's internal steady clock rather than by counting timer ticks, so it no longer drifts on a busy server. A 30-minute timer now runs for 30 minutes, not 30½. Changes to the system time (network time corrections, a Raspberry Pi setting its clock after boot, manual changes) don't affect a running countdown. | #4 |
| Preload | `preload` can be used any number of times without setting the value again, and works after the timer has run out naturally. | #1 |
| Topics | The incoming message's topic is carried through to **both** outputs. The node's Topic field can include `{{topic}}` to build a topic from the incoming one (e.g. `pump/{{topic}}`). | #2 |
| Stop with restart option | With *Restart countdown if message is received while running* ticked, a stop command no longer sends a stray *Timer On payload* (e.g. `true`) just before the *Timer Off payload*. | — |
| Pause | Pause/resume keeps the remaining time to the millisecond (1.x could gain up to a second per pause). Pausing a stopped timer is ignored. | — |
| Relative adjustments | `+5`, `-10` etc. sent while the timer is stopped now adjust the last value you set (or the configured value), not an internal placeholder. | — |
| Stop payload from message | *Timer Off payload* of type `msg.` accepts nested properties such as `payload.reason`, keeps the last value actually received, and no longer logs a warning for every message without it. | — |
| Output 2 | The cancel flag is now `msg.cancelled`. The old spelling `msg.cancled` is still sent alongside it. | — |
| New option: start from the set value | *Start and restart use the last set value* (off by default). When ticked, `set 20` followed by `start` runs for 20 instead of the configured countdown. See [Start vs preload](#start-vs-preload-two-different-values). | — |

Setting the countdown from an input (e.g. a dashboard slider, issue #3) was already possible and is described under [Control messages](#control-messages-topic--control) and in [Recipes](#recipes).

---

## Upgrading from 1.x – check these before you deploy

Most flows work unchanged. Check your flow if it relies on any of the following:

1. **`msg.cancelled` is the new name for `msg.cancled`.** Both are sent for now, so existing flows keep working, but please switch to `msg.cancelled`; the old spelling may be removed in a future major version.
2. **Topics on the outputs.** Output 2 now has a topic when the node has a Topic configured, or when the incoming message had one. Output 1 now also carries the incoming topic when the node's Topic field is blank (1.x sent no topic). If a downstream node uses `msg.topic` (e.g. an MQTT out node with a blank topic, a Join, or a Switch on topic), check it; remove the topic with a Change node (`Delete msg.topic`) if needed.
3. **Output 2 sends the full value straight away.** A 25-second count now outputs `25 sec` immediately, then `24 sec` one second later. In 1.x the first output was `24 sec`. Flows that count messages will see one extra.
4. **No stray start message on stop.** With *Restart countdown if message is received while running* ticked, a stop command used to send the Timer On payload and then the Timer Off payload on output 1; it now sends only the Timer Off payload.
5. **Control value `0` now stops a running timer** (with the normal stop output). In 1.x it was ignored.
6. **A numeric control message that starts a stopped timer uses the value you sent.** In 1.x it started from the configured value instead.
7. **Timer Off payload of type `msg.`:** a message without the property no longer replaces a value received earlier (see [below](#timer-off-payload-from-a-message-property)).
8. **Timing is slightly different, but correct.** Long countdowns finish on time instead of late.
9. **Requires Node-RED 2.0 or later** (and Node.js 14 or later). On older versions, stay on 1.6.0.

---

## Installation

Requires Node-RED 2.0 or later.

> **Version 2.0.0 is currently a test release.** Until it becomes the current version, the palette manager and a plain `npm install` still give you 1.6.0. To install 2.0.0, run `npm install node-red-contrib-countdown-3000@next` in your Node-RED user folder (usually `~/.node-red`), then restart Node-RED. To go back, run `npm install node-red-contrib-countdown-3000@1.6.0`.

- **Node-RED palette:** *Menu → Manage palette → Install*, search for `node-red-contrib-countdown-3000`.
- **Shell:** in your Node-RED user folder (usually `~/.node-red`) run
  `npm install node-red-contrib-countdown-3000`, then restart Node-RED.

---

## Node configuration

![Countdown-3000 node settings](images/node-settings.png)

| Setting | Meaning |
|---|---|
| **Topic** | Optional. Topic to put on output messages. `{{topic}}` is replaced by the topic of the incoming message. Leave blank to pass the incoming topic straight through. |
| **Timer On payload** | Sent on output 1 when the countdown starts. Any type, or *Nothing*. Default `true`. |
| **Timer Off payload** | Sent on output 1 when the countdown ends or is stopped. Any type, *Nothing*, or `msg.` to copy a property from the incoming message (see below). Default `false`. |
| **Countdown** | Countdown length. Seconds by default, minutes if the next box is ticked. |
| **Counter is in Minutes** | All values (configured and control) are minutes; output shows `M:SS min`. |
| **Restart countdown if message is received while running** | Any non-control message received while running restarts the count from the configured value (or the set value, if *Start and restart use the last set value* is ticked). |
| **Set time to new duration if control message is received while running** | Numeric control messages change a running count. Default on. |
| **Start countdown if control message is received while not running** | A numeric control message starts a stopped timer at the new value. |
| **Start and restart use the last set value** | New in 2.0.0, off by default. Start commands and restarts use the last value set by a control message instead of the *Countdown* value. `reset` still uses the *Countdown* value. See [Start vs preload](#start-vs-preload-two-different-values). |
| **Name** | Label shown in the editor. |

### Timer Off payload from a message property

Choose type `msg.` and enter a property path, e.g. `reason` or `payload.reason`. Every non-control message the node receives is checked for that property, and the **most recent value actually received** is sent when the timer stops. Messages without the property are ignored, so they don't overwrite an earlier value. The value is kept after the timer stops, so it is reused next time unless a newer one arrives.

If no message has ever had the property, the stop payload is the property name itself (as in 1.x) and a warning is logged.

---

## Inputs

### Standard messages (any topic except `control`)

| Payload (text is not case-sensitive) | Effect |
|---|---|
| `true`, `1`, `"1"`, `"on"`, `"start"` | Start the countdown from the **configured** value, or from the **set value** if *Start and restart use the last set value* is ticked. If it is already running or paused, it restarts. Sends the *Timer On payload*. |
| `false`, `0`, `"0"`, `"off"`, `"stop"` | Stop the countdown immediately and send the *Timer Off payload*. (This is sent even if the timer wasn't running.) |
| anything else | Ignored while stopped. While running, restarts the count (from the same value a start command uses) **only** if *Restart countdown if message is received while running* is ticked. |

The topic of every standard message is remembered and used for the outputs (see [Topics](#topics)).

### Control messages (`topic` = `control`)

`msg.topic` must be exactly `control`. Text payloads are not case-sensitive.

| Payload | Effect |
|---|---|
| `"cancel"` | Stop immediately. **No** Timer Off payload is sent on output 1; output 2 sends `0 sec` with `msg.cancelled: true`. |
| `"reset"` | Start again from the **configured** value (whether running or not), whatever the other settings. |
| `"pause"` | Toggle pause / resume. While paused the remaining time is frozen and output 2 repeats the paused value every second. Ignored if the timer isn't running. |
| `"preload"` | If stopped, start from the **last value set by a control message** (or the configured value if none has been set). Ignored if running or the value is 0. Can be repeated as often as you like. See [Start vs preload](#start-vs-preload-two-different-values). |
| a number | Set or adjust the countdown – see below. |

#### Setting and adjusting the time

| Payload | Treated as | Example (seconds mode) |
|---|---|---|
| Positive whole number, no sign | **Set** the time to this value | `90` or `"90"` → 90 s |
| Text with a `+` or `-` sign | **Add / subtract** | `"+30"` adds 30 s, `"-10"` subtracts 10 s |
| Negative number | **Subtract** | `-10` |
| Number with a fraction | **Add / subtract** the whole-number part | `12.5` adds 12 s, `-3.9` subtracts 3 s |
| `0` | Set to zero → stops a running timer | |

Note: a *number* typed as `+12` is just `12` to JavaScript, so it **sets** 12 rather than adding. To add, send the string `"+12"` or a fraction such as `12.1`.

What happens next depends on the state of the timer:

- **Running (or paused):** if *Set time to new duration…* is ticked, the count continues from the new value (a paused timer resumes). If the result is 0 or less, the timer stops and sends the Timer Off payload. If the option is not ticked, the running count is unchanged, but the new value is remembered for `preload`.
- **Stopped:** adjustments are applied to the last value set (or the configured value). If *Start countdown if control message is received while not running* is ticked, the timer starts at the new value; otherwise the value is stored, shown in the node status, and used by the next `preload`.

The value is never allowed to go below zero.

#### Start vs preload: two different values

The node keeps two values, and each command uses one of them:

| Value | Where it comes from | Used by |
|---|---|---|
| **Configured countdown** | The *Countdown* field in the node settings. Changes only when you edit the node and deploy. | `start` (and `true`, `1`, `"on"`), `reset`, and a restart while running |
| **Set value** | The last numeric control message (`30`, `"+5"`, `-3`…). Starts out equal to the configured countdown. | `preload` |

By default, `start` always runs for the configured time, while `preload` runs for whatever you last set. For example, with a configured countdown of 10 s, after sending `"+5"` three times to a stopped timer:

- `start` runs for **10 s**
- `preload` runs for **25 s**

Points to note:

- Every numeric control message updates the set value, whether the timer is running or stopped, and even if *Set time to new duration…* is unticked.
- A relative change while the timer is running is applied to the time remaining, and the result becomes the set value. If 7 s are left and you send `"+5"`, the count jumps to 12 and a later `preload` starts from 12.
- `start`, `reset`, `pause`, `cancel`, `preload` and the countdown running out never change the set value, so `preload` can be repeated.
- If the set value is 0 (after sending `0`, or an adjustment that goes below zero), `preload` is ignored until you set a new value.
- Redeploying the flow or restarting Node-RED resets the set value to the configured countdown.
- With *Start countdown if control message is received while not running* ticked, a numeric control message starts a stopped timer straight away, so you don't need `preload`; but you can't build up several `"+5"` steps first, because the first one starts the timer.

#### Making `start` use the set value

Many people expect `set 20` followed by `start` to run for 20. To get that behaviour, tick **Start and restart use the last set value** (new in 2.0.0, off by default). With it ticked:

| Value | Used by |
|---|---|
| **Configured countdown** | `reset` only, plus a fallback when the set value is 0 |
| **Set value** | `start` (and `true`, `1`, `"on"`), a restart while running, and `preload` |

With the example above (configured 10 s, `"+5"` sent three times), `start` now runs for **25 s**, and `reset` runs for 10 s.

It's off by default so that existing flows behave exactly as before. Before ticking it, check how your flow sends control values **while the timer is running**. A relative change while running stores the new remaining time as the set value, and the next start uses it. For example, a motion-sensor flow that sends `"+30"` to extend a running light timer would find the next `start` begins from whatever was left at the last extension, not from the configured time. If your flow does that, leave the option off and use `preload` when you want the set value.

When the option is ticked, the node status shows the set value while stopped (e.g. `Stopped: 25 sec`), so you can see what `start` will use.

---

## Outputs

### Output 1 – start / stop

- **Start:** the *Timer On payload*, when the countdown starts or restarts.
- **Stop:** the *Timer Off payload*, when the countdown reaches zero or is stopped. Not sent on `cancel`.
- Either can be set to *Nothing*.

### Output 2 – remaining time

`msg.payload` is a text string:

| Mode | Running | Paused |
|---|---|---|
| Seconds | `"42 sec"` | `"42 sec paused"` |
| Minutes | `"4:05 min"` | `"4:05 min paused"` |

- The full starting value is sent as soon as the count starts, then a message each time the displayed value changes (once a second).
- While paused, the paused value is repeated once a second.
- When the count ends, `"0 sec"` / `"0:00 min"` is sent with `msg.cancelled` set to `false` (normal end or stop) or `true` (`cancel`). The same value is also sent as `msg.cancled`, the 1.x spelling.
- Output 2 carries the same topic as output 1.

---

## Topics

The node remembers the topic of the most recent standard (non-control) message. Control messages never change it.

| Node Topic setting | Output topic |
|---|---|
| blank | The remembered incoming topic (or none). |
| plain text, e.g. `pump` | Always `pump`. |
| contains `{{topic}}`, e.g. `pool/{{topic}}/timer` | `{{topic}}` is replaced by the remembered incoming topic: incoming `pump` → `pool/pump/timer`. |

Because the topic comes from the most recent message, if you start the timer with topic `A` and stop it with topic `B`, the stop message has topic `B`.

---

## Node status

| Indicator | Meaning |
|---|---|
| Red dot `Stopped: …` | Not running. Shows the configured value, or a value set by control message. |
| Green dot `Running: …` / remaining time | Counting down. |
| Yellow ring `Paused: …` | Paused. |

---

## Recipes

**Set the duration from a dashboard slider (e.g. pool pump, 2–5 hours).** Tick *Counter is in Minutes* and *Start countdown if control message is received while not running*. Wire the slider to a Change node that sets `msg.topic` to `control` and `msg.payload` to the slider value × 60, then into the countdown. Moving the slider while it runs changes the remaining time (with *Set time to new duration…* ticked).

**Choose a duration first, start later.** Leave *Start countdown if control message…* unticked. Send `{topic:"control", payload:45}` to store 45; send `{topic:"control", payload:"preload"}` whenever you want to start a 45-unit count. Repeat `preload` as often as needed.

**Add time in steps, then start.** Leave *Start countdown if control message…* unticked. Send `{topic:"control", payload:"+5"}` as many times as you like (the node status shows the running total), then send `{topic:"control", payload:"preload"}` to start from that total. Don't use `start` here unless *Start and restart use the last set value* is ticked: by default `start` uses the configured countdown.

**Pause and resume with one button.** An Inject node with topic `control` and payload `pause`. Press once to pause, again to resume.

**Extend a running timer by 5 minutes** (minutes mode): send `{topic:"control", payload:"+5"}`.

**Stop without triggering the "off" action:** send `{topic:"control", payload:"cancel"}`.

---

## Test flow

The package includes a test flow, `examples/countdown-3000-test-flow.json`, with an inject node for every command and setting described in this guide. To load it, use **Menu → Import → Examples → node-red-contrib-countdown-3000** and pick the test flow, or import the file from the [GitHub repository](https://github.com/linker3000/node-red-contrib-countdown-3000/tree/master/examples). It opens in its own tab, "Countdown-3000 tests".

The tab has ten groups. Each group has its own countdown node set up for that test, with a debug node on each output:

| Group | Settings | Tests |
|---|---|---|
| A. Basic commands | Defaults, 10 s | All start and stop forms, ignored payloads, `cancel` / `reset` / `pause` / `preload`, setting and adjusting the time, invalid control payloads |
| B. Restart while running | Restart option ticked | Retriggering a running count; stop sends only the Timer Off payload |
| C. Start on control | Start on control ticked, set-while-running unticked | Control values start a stopped timer; values sent while running are stored for `preload`; repeated `preload` |
| D. Minutes mode | 2 min | `M:SS min` display, adjusting by minutes, pause |
| E. Topic template | `pool/{{topic}}/timer` | Topic building, including topics containing `/` |
| F. Topic blank | Defaults | Incoming topic passed to both outputs |
| G. Stop payload from a message | `msg.info.reason`, 5 s | Last received value kept; warning when none was ever received |
| H. Payloads set to Nothing | 5 s | Output 1 silent, output 2 still counts |
| I. Typed payloads | String on, JSON off | Custom start and stop payloads; `cancel` sends nothing on output 1 |
| J. Start uses set value | *Start and restart use the last set value* and *Restart while running* ticked | `start` and restarts use the set value; `reset` uses the configured value; set value 0 falls back to configured; a change while running updates the set value |

Each inject's name says what should happen, and the comment at the top of each group lists that countdown's settings. Tips:

- Open the Debug sidebar and filter it to **current flow**. The debug nodes also show the latest payload under each node.
- Some injects are labelled "while running" or "while stopped": start or stop that group's timer first.
- Run group G's first test straight after deploying, before sending any message with `info.reason`. Redeploy to run it again.
- The other files in the `examples` folder are the original 1.x example flows. They still work with 2.0.0.

---

## Change log

### 2.0.0
- Timer measures elapsed time with Node.js's steady (monotonic) clock, checked every 100 ms: no cumulative drift (#4), and unaffected by system time changes.
- `preload` repeatable and uses the last control-message value (#1).
- Incoming topic carried through to both outputs; `{{topic}}` placeholder in the Topic field (#2).
- With *Restart countdown if message is received while running* ticked, a stop command no longer sends a stray Timer On payload before the Timer Off payload.
- Pause/resume keeps millisecond precision; pause ignored while stopped.
- Relative adjustments while stopped are based on the last set value.
- Control value `0` stops a running timer.
- Output 2 only sends when the displayed value changes (plus once a second while paused).
- A numeric control message that starts a stopped timer uses the value sent.
- `msg.cancelled` added on output 2; `msg.cancled` still sent for compatibility.
- *Timer Off payload* `msg.` type supports nested properties, keeps the last value received and only warns if none was ever received.
- Topic placeholder `{{topic}}` is a plain text substitution (no HTML escaping).
- Paused node status no longer says "paused" twice.
- Uses Node-RED `send`/`done`, so Complete and Catch nodes work with this node.
- Editor help rewritten to match the node's behaviour.
- New option *Start and restart use the last set value* (off by default): start commands and restarts use the last value set by a control message; `reset` still uses the configured countdown.
- New test flow in `examples` covering every command and setting.
- Requires Node-RED 2.0 or later. The unused `is-number` dependency has been removed.
- Code reorganised and reduced in size.

### 1.6.0
- Fixed spurious `true` output sent under some circumstances.
- Clarified documentation of STOP and START commands.

### 1.5.0-L / 1.5.1-L
- Forked from countdown-2 v1.4.2. STOP and START commands fully evaluated (case-insensitive); output and status in seconds or minutes to match the node setting; countdown goes to zero; signed and fractional control values; `pause` and `preload` commands.

---

## Disclaimer

This node is provided **as is**, without warranty of any kind, express or implied, as set out in the MIT licence (see the `LICENSE` file). Use it at your own risk.

- **Test it for your own use case.** Check that it behaves as you need in your own flows, with your own settings and inputs, before relying on it. The included [test flow](#test-flow) is a starting point, not a guarantee.
- **Test before upgrading.** Version 2.0.0 changes some behaviour (see [Upgrading from 1.x](#upgrading-from-1x--check-these-before-you-deploy)). Try it on a test system or a copy of your flows before upgrading a system you depend on. You can go back to 1.6.0 at any time with `npm install node-red-contrib-countdown-3000@1.6.0` in your Node-RED folder.
- **Not for safety-critical use.** Don't rely on this node, or on Node-RED in general, as the only safeguard where a failure or wrong timing could cause injury, damage or loss: for example heating, pumps, machinery, locks or alarms. Use independent protection (thermostats, hardware timers, cut-outs) for anything that must fail safe.
- **Timers don't survive restarts.** A running countdown is lost if Node-RED restarts, the flow is redeployed or the device loses power. Design your flows so that this is safe.
- **No liability.** The authors and contributors accept no responsibility for any loss, damage or other consequence arising from the use of this node.
- **Limited support.** This is a spare-time project. Issues and suggestions are welcome on [GitHub](https://github.com/linker3000/node-red-contrib-countdown-3000/issues), but responses may take some time.

---

## Licence

MIT. Based on node-red-contrib-countdown-2 by Marc. Countdown-3000 by linker3000 (Nigel Kendrick), https://github.com/linker3000.
