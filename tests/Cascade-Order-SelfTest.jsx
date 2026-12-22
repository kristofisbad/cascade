//@target aftereffects

/*
 * Focused Cascade spatial-ordering self-test.
 *
 * Run from File > Scripts > Run Script File, or unattended from WSL with the
 * ae-extendscript-wsl runner (AE_SELFTEST). Passing fixtures are removed.
 * Failed fixtures remain inside one clearly named project folder.
 */

(function cascadeOrderSelfTest() {
    var TEST_NAME = "Cascade Order Self-Test v3";
    var FIXTURE_PREFIX = "__Cascade_Order_SelfTest_";
    var EXPECTED_TESTS = 18;
    var FPS = 25;
    var DELAY = 4 / FPS;
    var unattended = !!($.global.AE_SELFTEST && $.global.AE_SELFTEST.unattended);
    var sessionId = "cost_" + new Date().getTime();
    var testFolder = null;
    var currentFixture = null;
    var currentFixtureName = "";
    var api = null;
    var passed = 0;
    var failed = 0;
    var testsRun = 0;
    var results = [];
    var failures = [];
    var failedFixtures = [];
    var originalActiveItem = app.project ? app.project.activeItem : null;

    function errorText(error) {
        var text = error ? (error.description || String(error)) : "Unknown error";
        if (error && error.line !== undefined) text += " (line " + error.line + ")";
        return text;
    }

    function twoDigits(value) {
        return value < 10 ? "0" + value : String(value);
    }

    function assertTrue(condition, message) {
        if (!condition) throw new Error(message || "Assertion failed.");
    }

    function stepOf(layer) {
        var data = api.parseRigLine(layer.comment);
        return data ? Number(data.step) : NaN;
    }

    function assertStep(layer, expected, message) {
        var step = stepOf(layer);
        assertTrue(Math.abs(step - expected) < 0.001,
            message + " (" + layer.name + ": expected " + expected + ", got " + step + ")");
    }

    function assertSteps(layers, expected, message) {
        for (var i = 0; i < layers.length; i++) assertStep(layers[i], expected[i], message);
    }

    function makeFixture(name) {
        currentFixtureName = FIXTURE_PREFIX + sessionId + "_" + name;
        currentFixture = testFolder.items.addComp(currentFixtureName, 960, 540, 1, 8, FPS);
        currentFixture.time = 0;
        return currentFixture;
    }

    function test(name, callback) {
        testsRun++;
        var id = "ORDER-" + twoDigits(testsRun);
        var selftest = $.global.AE_SELFTEST;
        if (selftest && selftest.wants && !selftest.wants(id, name)) return;
        currentFixture = null;
        currentFixtureName = "";
        try {
            callback();
            passed++;
            results.push("PASS " + id + " - " + name);
            if (currentFixture) {
                try { currentFixture.remove(); } catch (cleanupError) {}
            }
        } catch (error) {
            failed++;
            var line = "FAIL " + id + " - " + name + ": " + errorText(error);
            results.push(line);
            failures.push(line);
            if (currentFixture) failedFixtures.push(currentFixtureName);
        }
    }

    function transform(layer, matchName) {
        return layer.property("ADBE Transform Group").property(matchName);
    }

    function position(layer) { return transform(layer, "ADBE Position"); }
    function scale(layer) { return transform(layer, "ADBE Scale"); }
    function rotation(layer) { return transform(layer, "ADBE Rotate Z"); }
    function opacity(layer) { return transform(layer, "ADBE Opacity"); }

    function addTarget(comp, name, point) {
        var layer = comp.layers.addShape();
        layer.name = name;
        transform(layer, "ADBE Anchor Point").setValue([0, 0]);
        position(layer).setValue(point || [100, 100]);
        scale(layer).setValue([100, 100]);
        rotation(layer).setValue(0);
        return layer;
    }

    function addRectangleTarget(comp, name, layerPoint, rectanglePoint) {
        var layer = addTarget(comp, name, layerPoint);
        var contents = layer.property("ADBE Root Vectors Group");
        var rectangle = contents.addProperty("ADBE Vector Shape - Rect");
        rectangle.property("ADBE Vector Rect Size").setValue([100, 100]);
        rectangle.property("ADBE Vector Rect Position").setValue(rectanglePoint);
        contents.addProperty("ADBE Vector Graphic - Fill");
        return layer;
    }

    function addTargets(comp, points, prefix) {
        var layers = [];
        for (var i = 0; i < points.length; i++) layers.push(addTarget(comp, prefix + " " + (i + 1), points[i]));
        return layers;
    }

    // The leader fades in over 0-1 s, so its motion never affects ordering.
    function animate(layer) {
        var property = opacity(layer);
        property.setValueAtTime(0, 0);
        property.setValueAtTime(1, 100);
        for (var i = 1; i <= property.numKeys; i++) {
            property.setInterpolationTypeAtKey(i, KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR);
        }
    }

    function selectLayers(comp, layers) {
        for (var i = 1; i <= comp.numLayers; i++) comp.layer(i).selected = false;
        for (i = 0; i < layers.length; i++) layers[i].selected = true;
    }

    // The first layer is the leader.
    function create(comp, layers, orderId) {
        if (opacity(layers[0]).numKeys === 0) animate(layers[0]);
        selectLayers(comp, layers);
        return api.createRig(comp, layers, orderId, "off");
    }

    function scatteredTargets(comp, prefix) {
        return addTargets(comp, [[50, 50], [300, 300], [550, 50], [550, 550], [50, 550]], prefix);
    }

    // No outer undo group: Cascade opens its own, and nesting them made AE
    // warn "Undo group mismatch" after a run.
    try {
        var scriptFile = new File(new File($.fileName).parent.parent.fullName + "/Cascade.jsx");
        assertTrue(scriptFile.exists, "Cascade.jsx was not found beside tests.");
        $.global.__CASCADE_TEST_MODE__ = true;
        $.evalFile(scriptFile);
        api = $.global.__CASCADE_TEST_API__;
        $.global.__CASCADE_TEST_MODE__ = undefined;
        assertTrue(api, "Cascade test API did not load.");
        testFolder = app.project.items.addFolder(FIXTURE_PREFIX + sessionId);

        test("Left uses visible X with Y tie-breaking", function () {
            var comp = makeFixture("Left");
            var layers = addTargets(comp, [[500, 50], [100, 500], [300, 300], [100, 20]], "Left");
            create(comp, layers, "left");
            assertSteps(layers, [3, 1, 2, 0], "Left step is wrong.");
        });

        test("Right reverses visible X while keeping deterministic ties", function () {
            var comp = makeFixture("Right");
            var layers = addTargets(comp, [[500, 50], [100, 500], [300, 300], [100, 20]], "Right");
            create(comp, layers, "right");
            assertSteps(layers, [0, 3, 1, 2], "Right step is wrong.");
        });

        test("Center uses 2D distance in a scattered layout", function () {
            var comp = makeFixture("Center");
            var layers = scatteredTargets(comp, "Center");
            create(comp, layers, "center");
            assertSteps(layers, [1, 0, 3, 4, 2], "Center step is wrong.");
        });

        test("Edges uses reverse 2D distance in a scattered layout", function () {
            var comp = makeFixture("Edges");
            var layers = scatteredTargets(comp, "Edges");
            create(comp, layers, "edges");
            assertSteps(layers, [0, 4, 2, 3, 1], "Edges step is wrong.");
        });

        test("Top and Bottom use visible Y with X tie-breaking", function () {
            var comp = makeFixture("Top_Bottom");
            var layers = scatteredTargets(comp, "Vertical");
            var rig = create(comp, layers, "top");
            assertSteps(layers, [0, 2, 1, 4, 3], "Top step is wrong.");
            api.updateRig(comp, rig.instanceId, "bottom", "off", []);
            assertSteps(layers, [3, 2, 4, 1, 0], "Bottom step is wrong.");
        });

        test("Leader spreads outward from the leader layer", function () {
            var comp = makeFixture("Leader");
            var layers = scatteredTargets(comp, "Spread");
            create(comp, [layers[2], layers[0], layers[1], layers[3], layers[4]], "leader");
            assertSteps(layers, [2, 1, 0, 3, 4], "Leader step is wrong.");
        });

        test("Every order staggers five followers Delay frames apart", function () {
            var comp = makeFixture("All_Orders");
            var layers = scatteredTargets(comp, "Timed");
            layers.push(addTarget(comp, "Timed 6", [420, 180]));
            var orders = ["left", "right", "center", "edges", "top", "bottom", "leader", "random"];
            for (var o = 0; o < orders.length; o++) {
                var rig = create(comp, layers, orders[o]);
                var leaderStep = stepOf(layers[0]);
                var seen = {};
                for (var i = 0; i < layers.length; i++) {
                    var step = stepOf(layers[i]);
                    assertTrue(!seen[String(step)] && step >= 0 && step < layers.length, orders[o] + " repeated a step.");
                    seen[String(step)] = true;
                    var halfway = (step - leaderStep) * DELAY + 0.5;
                    var value = opacity(layers[i]).valueAtTime(halfway, false);
                    assertTrue(Math.abs(value - 50) < 0.1, orders[o] + ": " + layers[i].name +
                        " is not halfway at its step time (got " + value + ").");
                }
                api.removeRig(comp, rig.instanceId);
            }
        });

        test("Parent rotation and non-uniform scale use visible comp-space X", function () {
            var comp = makeFixture("Parented");
            var parent = addTarget(comp, "Parent", [400, 300]);
            rotation(parent).setValue(90);
            scale(parent).setValue([150, 70]);
            var layers = addTargets(comp, [[0, 100], [0, -100]], "Child");
            for (var i = 0; i < layers.length; i++) {
                layers[i].parent = parent;
                rotation(layers[i]).setValue(0);
                scale(layers[i]).setValue([100, 100]);
            }
            position(layers[0]).setValue([0, 100]);
            position(layers[1]).setValue([0, -100]);
            var firstX = layers[0].sourcePointToComp([0, 0])[0];
            var secondX = layers[1].sourcePointToComp([0, 0])[0];
            create(comp, layers, "left");
            assertStep(layers[0], firstX < secondX ? 0 : 1, "Parented ordering ignored visible comp-space X.");
        });

        test("Ordering samples animated positions at the current frame", function () {
            var comp = makeFixture("Current_Frame");
            var layers = addTargets(comp, [[100, 200], [300, 200]], "Animated");
            position(layers[0]).setValueAtTime(0, [100, 200]);
            position(layers[0]).setValueAtTime(1, [500, 200]);
            comp.time = 1;
            create(comp, layers, "left");
            assertStep(layers[1], 0, "Current-frame left layer was not first.");
            assertStep(layers[0], 1, "Animated current-frame right layer was not last.");
        });

        test("Ordering uses visible bounds centers instead of anchor positions", function () {
            var comp = makeFixture("Visible_Center");
            var offset = addRectangleTarget(comp, "Offset bounds", [100, 200], [300, 0]);
            var normal = addRectangleTarget(comp, "Normal bounds", [300, 200], [0, 0]);
            create(comp, [offset, normal], "left");
            assertStep(normal, 0, "The visually left rectangle was not first.");
            assertStep(offset, 1, "The offset rectangle was sorted by its anchor instead of its bounds.");
        });

        test("Identical visible centers fall back to Timeline index", function () {
            var comp = makeFixture("Exact_Tie");
            var layers = addTargets(comp, [[300, 300], [300, 300], [300, 300]], "Tie");
            var expected = [layers[0], layers[1], layers[2]];
            expected.sort(function (first, second) { return first.index - second.index; });
            create(comp, layers, "left");
            for (var i = 0; i < expected.length; i++) {
                assertStep(expected[i], i, "Exact position tie was not resolved by Timeline index.");
            }
        });

        test("Random is kept on Update and new layers go last", function () {
            var comp = makeFixture("Random_Update");
            var layers = addTargets(comp, [[50, 50], [150, 100], [250, 150], [350, 200], [450, 250]], "Random");
            var rig = create(comp, layers, "random");
            var before = [];
            for (var i = 0; i < layers.length; i++) before.push(stepOf(layers[i]));
            var extra = addTarget(comp, "Random extra", [10, 10]);
            api.updateRig(comp, rig.instanceId, "random", "wave", [extra]);
            for (i = 0; i < layers.length; i++) assertStep(layers[i], before[i], "Random Update changed a stored step.");
            assertStep(extra, layers.length, "The added layer was not placed last.");
        });

        test("Changing From on Update recomputes every step", function () {
            var comp = makeFixture("Update_Order");
            var layers = addTargets(comp, [[100, 200], [300, 200], [500, 200]], "Row");
            var rig = create(comp, layers, "left");
            assertSteps(layers, [0, 1, 2], "Left step is wrong.");
            api.updateRig(comp, rig.instanceId, "right", "off", []);
            assertSteps(layers, [2, 1, 0], "Right after Update step is wrong.");
        });

        // Rows of 3 and 3 cells, 160 x 90 apart, the first layer leading.
        function gridTargets(comp, prefix) {
            return addTargets(comp, [[200, 150], [360, 150], [520, 150], [200, 240], [360, 240], [520, 240]], prefix);
        }

        test("Grid steps by row and column distance and times followers by it", function () {
            var comp = makeFixture("Grid");
            var layers = gridTargets(comp, "Grid");
            animate(layers[0]);
            var rig = api.createRig(comp, layers, "left", "off", { grid: "on" });
            assertSteps(layers, [0, 1, 2, 0, 1, 2], "Grid Left step is wrong.");
            assertTrue(rig.grid.columns === 3 && rig.grid.rows === 2, "The grid was not 3 x 2.");
            for (var i = 0; i < layers.length; i++) {
                var value = opacity(layers[i]).valueAtTime(stepOf(layers[i]) * DELAY + 0.5, false);
                assertTrue(Math.abs(value - 50) < 0.1, layers[i].name + " is not halfway at its step time (got " + value + ").");
            }
            api.updateRig(comp, rig.instanceId, "leader", "off", [], { grid: "on" });
            assertSteps(layers, [0, 1, 2, 1, Math.sqrt(2), Math.sqrt(5)], "Grid Leader step is wrong.");
            api.updateRig(comp, rig.instanceId, "edges", "off", [], { grid: "x" });
            assertSteps(layers, [0, 1, 0, 0, 1, 0], "Grid X only step is wrong.");
            api.updateRig(comp, rig.instanceId, "top", "off", []);
            assertSteps(layers, [0, 0, 0, 1, 1, 1], "Update without choices dropped the stored Grid.");
            api.updateRig(comp, rig.instanceId, "left", "off", [], { grid: "off" });
            assertSteps(layers, [0, 2, 4, 1, 3, 5], "Grid Off did not return to one step per layer.");
        });

        test("Grid reads the layout, not the moving frame", function () {
            var comp = makeFixture("Grid_Moving");
            var layers = gridTargets(comp, "Moving");
            position(layers[0]).setValueAtTime(0, [200, 500]);
            position(layers[0]).setValueAtTime(1, [200, 150]);
            var rig = api.createRig(comp, layers, "top", "off", { grid: "on" });
            assertSteps(layers, [0, 0, 0, 1, 1, 1], "The leader's start pose bent the grid.");
            comp.time = 0.4;
            api.updateRig(comp, rig.instanceId, "top", "off", [], { grid: "on" });
            assertSteps(layers, [0, 0, 0, 1, 1, 1], "Update read a frame of the running animation.");
        });

        test("Grid handles uneven rows, equal positions, and a turned parent", function () {
            var comp = makeFixture("Grid_Uneven");
            var layers = addTargets(comp, [[0, 0], [100, 4], [200, 0], [50, 90], [150, 90], [150, 90]], "Uneven");
            var parent = addTarget(comp, "Parent", [480, 200]);
            rotation(parent).setValue(30);
            for (var i = 0; i < layers.length; i++) layers[i].setParentWithJump(parent);
            create(comp, layers, "left");
            var rig = api.selectionContext(comp).instanceId;
            api.updateRig(comp, rig, "left", "off", [], { grid: "on" });
            assertSteps(layers, [0, 1, 2, 0.5, 1.5, 1.5], "Uneven grid step is wrong.");
        });

        test("Gaps moves the steps between and keeps the total", function () {
            var comp = makeFixture("Gaps");
            var layers = addTargets(comp, [[100, 200], [250, 200], [400, 200], [550, 200], [700, 200]], "Gap");
            animate(layers[0]);
            var rig = api.createRig(comp, layers, "left", "off", { gaps: "grow" });
            assertSteps(layers, [0, 0.25, 1, 2.25, 4], "Growing step is wrong.");
            var value = opacity(layers[3]).valueAtTime(2.25 * DELAY + 0.5, false);
            assertTrue(Math.abs(value - 50) < 0.1, "A fractional step is not timed exactly (got " + value + ").");
            api.updateRig(comp, rig.instanceId, "left", "seq", [], { gaps: "shrink" });
            assertSteps(layers, [0, 1.75, 3, 3.75, 4], "Shrinking step is wrong.");
            api.updateRig(comp, rig.instanceId, "left", "off", [], { gaps: "ends" });
            assertSteps(layers, [0, 0.5, 2, 3.5, 4], "Tight ends step is wrong.");
            api.updateRig(comp, rig.instanceId, "left", "off", [], { gaps: "even" });
            assertSteps(layers, [0, 1, 2, 3, 4], "Even did not restore equal delays.");
        });

        test("Equal distances are refused and two layers still work", function () {
            var comp = makeFixture("Grid_Two");
            var layers = addTargets(comp, [[100, 200], [300, 200]], "Two");
            animate(layers[0]);
            var refused = "";
            try {
                api.createRig(comp, layers, "center", "off", { grid: "on" });
            } catch (error) {
                refused = error.cascadeShort;
            }
            assertTrue(refused === "Nothing to stagger.", "Two equally far layers were not refused.");
            assertTrue(comp.numLayers === 2 && layers[1].comment === "", "The refusal changed the comp.");
            api.createRig(comp, layers, "right", "off", { grid: "on", gaps: "ends" });
            assertSteps(layers, [1, 0], "Two layers on a grid are wrong.");
        });

        assertTrue(testsRun === EXPECTED_TESTS, "Expected " + EXPECTED_TESTS + " tests but ran " + testsRun + ".");
    } catch (fatalError) {
        failed++;
        results.push("FAIL FATAL - " + errorText(fatalError));
        failures.push("FAIL FATAL - " + errorText(fatalError));
    } finally {
        $.global.__CASCADE_TEST_MODE__ = undefined;
        $.global.__CASCADE_TEST_API__ = undefined;
        if (failed === 0 && testFolder) {
            try { testFolder.remove(); } catch (folderError) {}
        }
        if (originalActiveItem) {
            try { originalActiveItem.openInViewer(); } catch (viewerError) {}
        }
    }

    var reportFile = new File(Folder.temp.fullName + "/Cascade-Order-SelfTest-" + sessionId + ".txt");
    var reportWritten = false;
    try {
        reportFile.encoding = "UTF-8";
        if (reportFile.open("w")) {
            reportFile.write(TEST_NAME + "\nSession: " + sessionId + "\nAfter Effects: " + app.version +
                "\nPassed: " + passed + "\nFailed: " + failed + "\n\n" + results.join("\n"));
            reportFile.close();
            reportWritten = true;
        }
    } catch (reportError) {
        try { reportFile.close(); } catch (closeError) {}
    }

    var summary = passed + " passed | " + failed + " failed";
    if (unattended) {
        $.global.AE_SELFTEST.report(failed === 0, summary, failures.concat(failedFixtures.length > 0 ?
            ["Failed fixtures preserved: " + failedFixtures.join(", ")] : []));
    } else {
        alert(summary + (failedFixtures.length > 0 ?
            "\n\nFailed fixtures preserved:\n- " + failedFixtures.join("\n- ") : "\n\nPassing fixtures removed.") +
            (reportWritten ? "\n\nReport: " + reportFile.fsName : ""), TEST_NAME);
    }
})();
