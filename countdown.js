/*
 Countdown-3000 V2.0.0

 Based on node-red-contrib-countdown-2 V1.4.2 by Marc. Countdown-3000 by
 linker3000 (Nigel Kendrick). MIT Licence. No warranties, use at your own risk.

 Changes from V1.6.0:
 - Countdown is measured against Node's monotonic clock (checked every 100 ms)
   instead of counting 1-second ticks, so it no longer drifts on a busy server
   (issue #4) and is not affected by system clock changes.
 - "preload" can be repeated and works after the timer has run out; it starts
   from the last value set by a control message, or the configured value (#1).
 - The incoming msg.topic is carried to both outputs, and the Topic field may
   contain {{topic}} to build a topic from the incoming one (#2).
 - With "Restart countdown if message is received while running" ticked, a
   stop command no longer sends a stray Timer On payload before Timer Off.
 - Pause/resume keeps the remaining time to the millisecond; pause is ignored
   while the timer is stopped.
 - Relative adjustments ("+3", -5, 10.1) while stopped are based on the last
   value set (or the configured value).
 - Control value 0 stops a running timer.
 - A numeric control message that starts a stopped timer uses the value sent,
   not the configured value.
 - Output 2 sends the full value as soon as the count starts, then a message
   each time the displayed value changes; while paused, once a second.
 - Output 2 end message carries msg.cancelled; msg.cancled (old spelling) is
   also set for compatibility with 1.x flows.
 - Timer Off payload of type msg.: nested property paths are supported; the
   most recent value received is kept, and messages without the property are
   ignored instead of overwriting it.
 - Uses Node-RED send/done so Complete and Catch nodes work.
 - New option "Start and restart use the last set value" (off by default):
   start commands and restart-while-running use the last value set by a
   control message instead of the configured countdown; reset still uses the
   configured countdown.
*/

module.exports = function(RED) {
    "use strict";

    var TICK_MS = 100;

    // Monotonic milliseconds: unaffected by system clock changes (NTP
    // corrections, a Raspberry Pi setting its clock after boot, manual changes).
    function nowMs() {
        var t = process.hrtime();
        return t[0] * 1000 + t[1] / 1e6;
    }

    function countdown(config) {
        RED.nodes.createNode(this, config);
        var node = this;
        node.config = config;

        var ticker = null;
        var targetEndTime = null;   // monotonic ms while running
        var remainingMs = 0;        // authoritative while paused
        var displayedSecs = -1;     // last value sent on output 2
        var lastPausedEmit = 0;
        var timeinmins = !!node.config.minuteCounter;
        var configSecs = toSecs(parseInt(node.config.timer) || 0);
        var lastSetSecs = configSecs; // last value set via control message
        var startUsesSetValue = !!node.config.startUsesSetValue;

        // Value used by start commands and restart-while-running: the configured
        // countdown, or (option ticked) the last set value if it is above zero.
        function startSecs() {
            return (startUsesSetValue && lastSetSecs > 0) ? lastSetSecs : configSecs;
        }
        var timerPaused = false;
        var storedTopic = null;

        // Timer Off payload of type msg.: last value seen on an incoming message
        var stopProp = String(node.config.payloadTimerStop || "");
        var stopValue;
        var haveStopValue = false;

        function toSecs(units) { return timeinmins ? units * 60 : units; }

        // Display string; output 2 adds " paused" while paused, status does not.
        function fmt(secs, pausedSuffix) {
            var s = Math.max(0, secs);
            var display = timeinmins
                ? Math.floor(s / 60) + ":" + (s % 60).toString().padStart(2, "0") + " min"
                : s + " sec";
            if (pausedSuffix && timerPaused) display += " paused";
            return display;
        }

        function status(fill, shape, text) { node.status({ fill: fill, shape: shape, text: text }); }

        function running() { return ticker !== null; }

        function remainingSecs() {
            if (timerPaused || !targetEndTime) return Math.ceil(remainingMs / 1000);
            return Math.max(0, Math.ceil((targetEndTime - nowMs()) / 1000));
        }

        function isStopCommand(p) {
            if (p === false || p === 0) return true;
            var s = String(p).toLowerCase();
            return s === "off" || s === "stop" || s === "0";
        }
        function isStartCommand(p) {
            if (p === true || p === 1) return true;
            var s = String(p).toLowerCase();
            return s === "on" || s === "start" || s === "1";
        }

        // Configured topic (with {{topic}}, {{ topic }} or {{{topic}}} replaced
        // by the incoming topic), otherwise the incoming topic itself.
        function topicFor(incoming) {
            var inc = (incoming === undefined || incoming === null) ? undefined : incoming;
            if (node.config.topic && node.config.topic !== "") {
                return node.config.topic.replace(/\{\{\{?\s*topic\s*\}?\}\}/g, inc === undefined ? "" : String(inc));
            }
            return inc;
        }

        function withTopic(msg) {
            var t = topicFor(storedTopic);
            if (t !== undefined) msg.topic = t;
            return msg;
        }

        function emitRemaining(secs, force) {
            if (!force && secs === displayedSecs) return;
            displayedSecs = secs;
            node.send([null, withTopic({ payload: fmt(secs, true) })]);
        }

        function startTimer(fromSecs) {
            timerPaused = false;
            remainingMs = Math.max(0, fromSecs) * 1000;
            targetEndTime = nowMs() + remainingMs;
            displayedSecs = -1;
            status("green", "dot", "Running: " + fmt(fromSecs));
            if (node.config.payloadTimerStartType !== "nul") {
                var msg = withTopic({});
                msg.payload = RED.util.evaluateNodeProperty(node.config.payloadTimerStart, node.config.payloadTimerStartType, node);
                node.send([msg, null]);
            }
            if (!ticker) ticker = setInterval(tick, TICK_MS);
        }

        function stopTimer(output) {
            if (output === undefined) output = true;
            endTicker();
            status("red", "dot", "Stopped: " + (startUsesSetValue ? fmt(startSecs())
                : (timeinmins ? (parseInt(node.config.timer) || 0) + " min" : configSecs + " sec")));

            var stopOut = null;
            if (output && node.config.payloadTimerStopType !== "nul") {
                stopOut = withTopic({});
                if (node.config.payloadTimerStopType === "msg") {
                    if (!haveStopValue) {
                        node.warn("Stop property '" + stopProp + "' was not found on any message; sending the property name");
                    }
                    stopOut.payload = haveStopValue ? stopValue : stopProp;
                } else {
                    stopOut.payload = RED.util.evaluateNodeProperty(node.config.payloadTimerStop, node.config.payloadTimerStopType, node);
                }
            }
            var remaining = withTopic({ payload: fmt(0, true), cancelled: !output });
            remaining.cancled = remaining.cancelled; // 1.x spelling, kept for compatibility
            displayedSecs = 0;
            node.send([stopOut, remaining]);
        }

        function endTicker() {
            if (ticker) { clearInterval(ticker); ticker = null; }
            targetEndTime = null;
            remainingMs = 0;
            timerPaused = false;
        }

        function pause() {
            if (timerPaused || !running()) return;
            remainingMs = Math.max(0, targetEndTime - nowMs());
            targetEndTime = null;
            timerPaused = true;
            lastPausedEmit = 0;
            status("yellow", "ring", "Paused: " + fmt(remainingSecs()));
        }

        function resume() {
            if (!timerPaused) return;
            timerPaused = false;
            targetEndTime = nowMs() + remainingMs;
            status("green", "dot", "Running: " + fmt(remainingSecs()));
        }

        function tick() {
            if (timerPaused) {
                var now = nowMs();
                if (now - lastPausedEmit >= 1000) {
                    lastPausedEmit = now;
                    emitRemaining(remainingSecs(), true);
                    status("yellow", "ring", "Paused: " + fmt(remainingSecs()));
                }
                return;
            }
            if (!targetEndTime) return;
            var secs = remainingSecs();
            if (secs <= 0) { stopTimer(true); return; }
            emitRemaining(secs, false);
            status("green", "dot", fmt(secs));
        }

        // Returns {type:'absolute'|'relative', value} in configured units, or null.
        function parseControlValue(payload) {
            if (typeof payload !== "number" && typeof payload !== "string") return null;
            var str = typeof payload === "string" ? payload.trim() : "";
            if (str === "" && typeof payload === "string") return null;
            var n = Number(typeof payload === "string" ? str : payload);
            if (!isFinite(n)) return null;
            var signed = str.startsWith("+") || str.startsWith("-");
            if (Number.isInteger(n) && n >= 0 && !signed) return { type: "absolute", value: n };
            return { type: "relative", value: Math.trunc(n) };
        }

        function handleControl(payload) {
            if (typeof payload === "string") {
                switch (payload.trim().toLowerCase()) {
                    case "cancel":  stopTimer(false); return;
                    case "reset":   startTimer(configSecs); return;
                    case "pause":   if (timerPaused) { resume(); } else { pause(); } return;
                    case "preload": if (!running() && lastSetSecs > 0) { startTimer(lastSetSecs); } return;
                }
            }
            var parsed = parseControlValue(payload);
            if (!parsed) return;

            var base = running() ? remainingSecs() : lastSetSecs;
            var newSecs = parsed.type === "absolute" ? toSecs(parsed.value) : base + toSecs(parsed.value);
            newSecs = Math.max(0, newSecs);
            lastSetSecs = newSecs;

            if (running()) {
                if (!node.config.setTimeToNewWhileRunning) return;
                if (newSecs <= 0) { stopTimer(true); return; }
                timerPaused = false;
                remainingMs = newSecs * 1000;
                targetEndTime = nowMs() + remainingMs;
                displayedSecs = -1;
                status("green", "dot", "Running: " + fmt(newSecs));
            } else {
                if (node.config.startCountdownOnControlMessage && newSecs > 0) startTimer(newSecs);
                else status("red", "dot", "Stopped: " + fmt(newSecs));
            }
        }

        function handleInput(msg) {
            if (msg.topic === "control") { handleControl(msg.payload); return; }

            storedTopic = msg.topic;

            if (node.config.payloadTimerStopType === "msg") {
                var v;
                try { v = RED.util.getMessageProperty(msg, stopProp); } catch (e) { v = undefined; }
                if (v !== undefined) { stopValue = v; haveStopValue = true; }
            }

            if (isStopCommand(msg.payload)) { stopTimer(true); return; }
            if (isStartCommand(msg.payload) || (running() && node.config.resetWhileRunning)) {
                startTimer(startSecs());
            }
        }

        status("red", "dot", "INIT Stopped: " + fmt(configSecs));

        node.on("input", function(msg, send, done) {
            try {
                handleInput(msg);
                if (done) done();
            } catch (err) {
                if (done) done(err); else node.error(err, msg);
            }
        });

        node.on("close", function() { endTicker(); });
    }

    RED.nodes.registerType("countdown", countdown);
};
