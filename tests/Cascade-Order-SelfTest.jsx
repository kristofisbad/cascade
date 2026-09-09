//@target aftereffects

/*
 * Focused Cascade v8 spatial-ordering self-test.
 *
 * Run from File > Scripts > Run Script File. Passing fixtures are removed.
 * Failed fixtures remain inside one clearly named project folder.
 */

(function cascadeOrderSelfTest() {
    var TEST_NAME = "Cascade Order Self-Test v2";
    var FIXTURE_PREFIX = "__Cascade_Order_SelfTest_";
    var EXPECTED_TESTS = 9;
    var sessionId = "cost_" + new Date().getTime();
    var testFolder = null;
    var currentFixture = null;
    var currentFixtureName = "";
    var api = null;
    var passed = 0;
    var failed = 0;
    var testsRun = 0;
    var results = [];
    var failedFixtures = [];
    var originalActiveItem = app.project ? app.project.activeItem : null;

    function errorText(error) {
        var text = error ? error.toString() : "Unknown error";
        if (error && error.line !== undefined) text += " (line " + error.line + ")";
        return text;
    }

    function twoDigits(value) {
        return value < 10 ? "0" + value : String(value);
    }

    function assertTrue(condition, message) {
        if (!condition) throw new Error(message || "Assertion failed.");
    }

    function assertStep(layer, expected, message) {
        var data = api.parseRigLine(layer.comment);
        assertTrue(data && Math.abs(Number(data.step) - expected) < 0.001,
            message + " (expected " + expected + ", got " + (data ? data.step : "none") + ")");
    }

    function makeFixture(name) {
        currentFixtureName = FIXTURE_PREFIX + sessionId + "_" + name;
        currentFixture = testFolder.items.addComp(currentFixtureName, 960, 540, 1, 8, 25);
        currentFixture.time = 0;
        return currentFixture;
    }

    function test(name, callback) {
        testsRun++;
        var id = "ORDER-" + twoDigits(testsRun);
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
            results.push("FAIL " + id + " - " + name + ": " + errorText(error));
            if (currentFixture) failedFixtures.push(currentFixtureName);
        }
    }

    function transform(layer, matchName) {
        return layer.property("ADBE Transform Group").property(matchName);
    }

    function position(layer) {
        return transform(layer, "ADBE Position");
    }

    function scale(layer) {
        return transform(layer, "ADBE Scale");
    }

    function rotation(layer) {
        return transform(layer, "ADBE Rotate Z");
    }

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
        for (var i = 0; i < points.length; i++) {
            layers.push(addTarget(comp, prefix + " " + (i + 1), points[i]));
        }
        return layers;
    }

    function selectLayers(comp, layers) {
        for (var i = 1; i <= comp.numLayers; i++) comp.layer(i).selected = false;
        for (i = 0; i < layers.length; i++) layers[i].selected = true;
    }

    function create(comp, layers, orderId) {
        selectLayers(comp, layers);
        return api.createRig(comp, layers, ["y"], true, orderId);
    }

    function scatteredTargets(comp, prefix) {
        return addTargets(comp, [
            [50, 50],
            [300, 300],
            [550, 50],
            [550, 550],
            [50, 550]
        ], prefix);
    }

    app.beginUndoGroup(TEST_NAME);
    try {
        var scriptFile = new File(new File($.fileName).parent.parent.fullName + "/Cascade.jsx");
        assertTrue(scriptFile.exists, "Cascade.jsx was not found beside tests.");
        $.global.__CASCADE_TEST_MODE__ = true;
        $.evalFile(scriptFile);
        api = $.global.__CASCADE_TEST_API__;
        delete $.global.__CASCADE_TEST_MODE__;
        assertTrue(api, "Cascade test API did not load.");
        testFolder = app.project.items.addFolder(FIXTURE_PREFIX + sessionId);

        test("Left to right uses visible X and Y tie-breaking", function () {
            var comp = makeFixture("Left");
            var layers = addTargets(comp, [[500, 50], [100, 500], [300, 300], [100, 20]], "Left");
            create(comp, layers, "left");
            assertStep(layers[3], 0, "Upper far-left layer was not first.");
            assertStep(layers[1], 1, "Lower far-left layer did not follow the upper layer.");
            assertStep(layers[2], 2, "Middle layer step is wrong.");
            assertStep(layers[0], 3, "Right layer was not last.");
        });

        test("Right to left reverses visible X while keeping deterministic ties", function () {
            var comp = makeFixture("Right");
            var layers = addTargets(comp, [[500, 50], [100, 500], [300, 300], [100, 20]], "Right");
            create(comp, layers, "right");
            assertStep(layers[0], 0, "Right layer was not first.");
            assertStep(layers[2], 1, "Middle layer step is wrong.");
            assertStep(layers[3], 2, "Upper far-left tie was not deterministic.");
            assertStep(layers[1], 3, "Lower far-left layer was not last.");
        });

        test("Center first uses 2D distance in a scattered layout", function () {
            var comp = makeFixture("Center");
            var layers = scatteredTargets(comp, "Center");
            create(comp, layers, "center");
            var expected = [1, 0, 3, 4, 2];
            for (var i = 0; i < layers.length; i++) {
                assertStep(layers[i], expected[i], "Center-first spatial step is wrong.");
            }
        });

        test("Edges first uses reverse 2D distance in a scattered layout", function () {
            var comp = makeFixture("Edges");
            var layers = scatteredTargets(comp, "Edges");
            create(comp, layers, "edges");
            var expected = [0, 4, 2, 3, 1];
            for (var i = 0; i < layers.length; i++) {
                assertStep(layers[i], expected[i], "Edges-first spatial step is wrong.");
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
            assertStep(layers[0], firstX < secondX ? 0 : 1,
                "Parented ordering ignored visible comp-space X.");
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

        test("Random remains unchanged on Update", function () {
            var comp = makeFixture("Random_Update");
            var layers = addTargets(comp, [
                [50, 50], [150, 100], [250, 150], [350, 200], [450, 250]
            ], "Random");
            var rig = create(comp, layers, "random");
            var before = [];
            for (var i = 0; i < layers.length; i++) {
                before.push(Number(api.parseRigLine(layers[i].comment).step));
            }
            api.updateRig(comp, rig.instanceId, ["y"], false, "random");
            for (i = 0; i < layers.length; i++) {
                assertStep(layers[i], before[i], "Random Update changed a stored step.");
            }
        });

        assertTrue(testsRun === EXPECTED_TESTS,
            "Expected " + EXPECTED_TESTS + " tests but ran " + testsRun + ".");

    } catch (fatalError) {
        failed++;
        results.push("FAIL FATAL - " + errorText(fatalError));
    } finally {
        delete $.global.__CASCADE_TEST_MODE__;
        delete $.global.__CASCADE_TEST_API__;
        if (failed === 0 && testFolder) {
            try { testFolder.remove(); } catch (folderError) {}
        }
        if (originalActiveItem) {
            try { originalActiveItem.openInViewer(); } catch (viewerError) {}
        }
        try { app.endUndoGroup(); } catch (undoError) {}
    }

    var reportFile = new File(
        Folder.temp.fullName + "/Cascade-Order-SelfTest-" + sessionId + ".txt"
    );
    var reportWritten = false;
    try {
        reportFile.encoding = "UTF-8";
        if (reportFile.open("w")) {
            reportFile.write(
                TEST_NAME + "\n" +
                "Session: " + sessionId + "\n" +
                "After Effects: " + app.version + "\n" +
                "Passed: " + passed + "\n" +
                "Failed: " + failed + "\n\n" +
                results.join("\n")
            );
            reportFile.close();
            reportWritten = true;
        }
    } catch (reportError) {
        try { reportFile.close(); } catch (closeError) {}
    }

    var summary = passed + " passed | " + failed + " failed";
    var fixtureText = failedFixtures.length > 0 ?
        "\n\nFailed fixtures preserved:\n- " + failedFixtures.join("\n- ") :
        "\n\nPassing fixtures removed.";
    alert(
        summary + fixtureText +
        (reportWritten ? "\n\nReport: " + reportFile.fsName : ""),
        TEST_NAME
    );

})();
