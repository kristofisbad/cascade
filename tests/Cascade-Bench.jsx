//@target aftereffects

/*
 * Cascade expression benchmark.
 *
 * Unattended: node <skill>/scripts/run-ae-selftest.mjs --timeout 600 tests/Cascade-Bench.jsx
 * Manual: File > Scripts > Run Script File, then read the summary alert.
 *
 * For 10, 50 and 100 followers it builds one fixture comp with a leader keyed
 * on Position, Scale, Opacity, Rotation and two effect parameters, creates
 * the rig through the test API the self-test uses, and times script-side
 * evaluation of every wired follower property over fresh frames (AE caches a
 * property's result per frame), minus the cost of the same number of calls on
 * the same properties before Cascade wired them. Use it to compare expression
 * versions: in AE 26.5 the render queue and saveFrameToPng could not be timed
 * from a script. Every fixture comp is removed afterwards.
 */

(function cascadeBench() {
    var SIZES = [10, 50, 100];
    var FRAMES = 10;
    var FPS = 25;
    var PROPS_PER_FOLLOWER = 6;
    // Cascade's default delay is 4 frames per follower: sampling starts one
    // second after the last follower's delayed start, so every follower reads
    // the leader inside its keyframed span (not clamped before the first key).
    var DELAY_FRAMES = 4;
    var sampleStart = 0;
    var selftest = $.global.AE_SELFTEST;
    var unattended = !!(selftest && selftest.unattended);
    var api = null;
    var folder = null;
    var pass = 0;
    var ok = true;
    var summary = "";
    var lines = [];
    var parts = [];

    function transform(layer, matchName) {
        return layer.property("ADBE Transform Group").property(matchName);
    }

    function effectParam(layer, effectName, index) {
        return layer.property("ADBE Effect Parade").property(effectName).property(index);
    }

    function addBox(comp, name, point) {
        var layer = comp.layers.addShape();
        layer.name = name;
        var contents = layer.property("ADBE Root Vectors Group").addProperty("ADBE Vector Group").property("ADBE Vectors Group");
        contents.addProperty("ADBE Vector Shape - Rect").property("ADBE Vector Rect Size").setValue([40, 40]);
        contents.addProperty("ADBE Vector Graphic - Fill");
        transform(layer, "ADBE Anchor Point").setValue([0, 0]);
        transform(layer, "ADBE Position").setValue(point);
        return layer;
    }

    function addEffect(layer, matchName, name) {
        var effect = layer.property("ADBE Effect Parade").addProperty(matchName);
        effect.name = name;
        return effect;
    }

    function keys(property, pairs) {
        for (var i = 0; i < pairs.length; i++) property.setValueAtTime(pairs[i][0], pairs[i][1]);
        return property;
    }

    // The properties Cascade wires, in the same order on every layer.
    function copiedProperties(layer) {
        return [
            transform(layer, "ADBE Position"),
            transform(layer, "ADBE Scale"),
            transform(layer, "ADBE Opacity"),
            transform(layer, "ADBE Rotate Z"),
            effectParam(layer, "Gaussian Blur", 1),
            effectParam(layer, "Drop Shadow", 4)
        ];
    }

    // Milliseconds per frame to evaluate `properties` on FRAMES fresh frames.
    function msPerFrame(comp, properties) {
        var first = sampleStart + pass * FRAMES;
        pass++;
        var start = new Date().getTime();
        for (var f = 0; f < FRAMES; f++) {
            for (var i = 0; i < properties.length; i++) properties[i].valueAtTime((first + f) * comp.frameDuration, false);
        }
        return (new Date().getTime() - start) / FRAMES;
    }

    function quicker(first, second) {
        return first < second ? first : second;
    }

    function rounded(value) {
        return Math.round(value * 10) / 10;
    }

    // One fixture comp per size: leader + size followers, all with the same
    // two effects, the leader keyed on every copied property.
    function benchSize(size) {
        pass = 0;
        sampleStart = size * DELAY_FRAMES + FPS;
        var comp = folder.items.addComp("__Cascade_Bench_" + size, 1280, 720, 1, 40, FPS);
        var leader = addBox(comp, "Leader", [60, 600]);
        var layers = [leader];
        var followers = [];
        for (var i = 0; i < size; i++) {
            var follower = addBox(comp, "Follower " + (i + 1), [80 + (i % 10) * 120, 120 + Math.floor(i / 10) * 60]);
            followers.push(follower);
            layers.push(follower);
        }
        for (i = 0; i < layers.length; i++) {
            addEffect(layers[i], "ADBE Gaussian Blur 2", "Gaussian Blur");
            addEffect(layers[i], "ADBE Drop Shadow", "Drop Shadow");
        }
        var end = 30; // past sampleStart + 4 passes for 100 followers (17.6 s)
        keys(transform(leader, "ADBE Position"), [[0, [60, 600]], [end, [300, 300]]]);
        keys(transform(leader, "ADBE Scale"), [[0, [40, 40]], [end, [100, 100]]]);
        keys(transform(leader, "ADBE Opacity"), [[0, 0], [end, 100]]);
        keys(transform(leader, "ADBE Rotate Z"), [[0, 0], [end, 45]]);
        keys(effectParam(leader, "Gaussian Blur", 1), [[0, 0], [end, 20]]);
        keys(effectParam(leader, "Drop Shadow", 4), [[0, 0], [end, 40]]);

        var probe = [];
        for (i = 0; i < followers.length; i++) {
            var own = copiedProperties(followers[i]);
            for (var p = 0; p < own.length; p++) probe.push(own[p]);
        }
        // Two passes each, keeping the quicker one: the first wired pass also
        // compiles the expressions, and a single pass can catch a slow frame.
        var unwired = quicker(msPerFrame(comp, probe), msPerFrame(comp, probe));

        var rig = api.createRig(comp, layers, "left", "off");
        var wired = [];
        for (i = 0; i < followers.length; i++) {
            api.walkOwnedExpressions(followers[i], rig.instanceId, function (property) { wired.push(property); });
        }
        var wiredMs = quicker(msPerFrame(comp, wired), msPerFrame(comp, wired));
        // A partially wired rig makes the two sides call a different number of
        // properties, so scale the unwired cost to the wired call count.
        var scale = probe.length > 0 && wired.length > 0 ? wired.length / probe.length : 1;
        var overhead = unwired * scale;
        var mismatched = wired.length !== size * PROPS_PER_FOLLOWER;
        if (mismatched) {
            lines.push(size + " followers: Cascade wired " + wired.length + " of " +
                size * PROPS_PER_FOLLOWER + " properties; skipped " + rig.skipped.join(" / "));
        }
        var result = {
            size: size,
            wiredCount: wired.length,
            probeCount: probe.length,
            mismatched: mismatched,
            unwired: rounded(overhead),
            wired: rounded(wiredMs),
            perFrame: rounded(wiredMs - overhead)
        };
        comp.remove();
        return result;
    }

    try {
        var scriptFile = new File(new File($.fileName).parent.parent.fullName + "/Cascade.jsx");
        if (!scriptFile.exists) throw new Error("Cascade.jsx was not found beside tests.");
        $.global.__CASCADE_TEST_MODE__ = true;
        $.evalFile(scriptFile);
        api = $.global.__CASCADE_TEST_API__;
        $.global.__CASCADE_TEST_MODE__ = undefined;
        if (!api) throw new Error("Cascade test API did not load.");

        folder = app.project.items.addFolder("__Cascade_Bench_" + new Date().getTime());
        var results = [];
        var mismatched = [];
        for (var s = 0; s < SIZES.length; s++) {
            var result = benchSize(SIZES[s]);
            results.push(result);
            parts.push(result.size + " followers " + result.perFrame + " ms (" + result.wiredCount + " props, " +
                result.wired + " wired - " + result.unwired + " base)");
            if (result.mismatched) mismatched.push(result.size);
        }
        for (s = 0; s < results.length; s++) {
            lines.push(results[s].size + " followers: " + results[s].wiredCount + " of " +
                results[s].probeCount + " properties wired, " + results[s].wired +
                " ms/frame wired, " + results[s].unwired + " ms/frame unwired, net " +
                results[s].perFrame + " ms/frame");
        }
        summary = "Cascade rig, " + app.project.expressionEngine + ", " + FRAMES + " frames per pass: " + parts.join(", ");
        if (mismatched.length > 0) {
            ok = false;
            summary += "; wiring mismatch at " + mismatched.join(" and ") + " followers, see lines";
        }
    } catch (error) {
        ok = false;
        summary = "Bench threw: " + (error.description || String(error)) + " (line " + error.line + ")" +
            (parts.length > 0 ? " after " + parts.join(", ") : "");
    } finally {
        $.global.__CASCADE_TEST_MODE__ = undefined;
        $.global.__CASCADE_TEST_API__ = undefined;
        try { if (folder) folder.remove(); } catch (cleanupError) {}
    }

    if (unattended) {
        selftest.report(ok, summary, lines);
    } else {
        alert("Cascade Bench\n\n" + summary + (lines.length > 0 ? "\n\n" + lines.join("\n") : ""));
    }
})();
