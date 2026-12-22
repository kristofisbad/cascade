//@target aftereffects

/*
 * Comprehensive Cascade in-app self-test.
 *
 * Run from File > Scripts > Run Script File, or unattended from WSL with the
 * ae-extendscript-wsl runner (AE_SELFTEST). Passing fixtures are removed.
 * Failed fixtures remain inside one clearly named project folder.
 */

(function cascadeSelfTest() {
    var TEST_NAME = "Cascade Self-Test v9";
    var FIXTURE_PREFIX = "__Cascade_SelfTest_";
    var EXPECTED_TESTS = 37;
    var FPS = 25;
    var DELAY = 4 / FPS;
    var unattended = !!($.global.AE_SELFTEST && $.global.AE_SELFTEST.unattended);
    var sessionId = "cst_" + new Date().getTime();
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

    // In AE ExtendScript, "text" + array is vector math and throws, so
    // arrays are always formatted with join.
    function describe(value) {
        return value instanceof Array ? "[" + value.join(", ") + "]" : String(value);
    }

    function assertNear(actual, expected, epsilon, message) {
        var tolerance = epsilon === undefined ? 0.05 : epsilon;
        if (expected instanceof Array) {
            assertTrue(actual instanceof Array && actual.length >= expected.length,
                message + " (expected an array, got " + describe(actual) + ")");
            for (var i = 0; i < expected.length; i++) {
                if (Math.abs(actual[i] - expected[i]) > tolerance) {
                    throw new Error(message + " (component " + i + ": expected " +
                        expected[i] + ", got " + actual[i] + ")");
                }
            }
            return;
        }
        if (Math.abs(actual - expected) > tolerance) {
            throw new Error(message + " (expected " + expected + ", got " + actual + ")");
        }
    }

    function makeFixture(name) {
        currentFixtureName = FIXTURE_PREFIX + sessionId + "_" + name;
        currentFixture = testFolder.items.addComp(currentFixtureName, 960, 540, 1, 8, FPS);
        currentFixture.workAreaStart = 0;
        currentFixture.workAreaDuration = 3;
        return currentFixture;
    }

    function test(name, callback) {
        testsRun++;
        var id = "C" + twoDigits(testsRun);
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
        } finally {
            $.global.__CASCADE_TEST_FAIL__ = undefined;
        }
    }

    // ---------- Fixture helpers ----------

    function transform(layer, matchName) {
        return layer.property("ADBE Transform Group").property(matchName);
    }

    function position(layer) { return transform(layer, "ADBE Position"); }
    function scale(layer) { return transform(layer, "ADBE Scale"); }
    function opacity(layer) { return transform(layer, "ADBE Opacity"); }

    function contents(layer) {
        return layer.property("ADBE Root Vectors Group").property("Rectangle 1").property("ADBE Vectors Group");
    }

    function rectSize(layer) {
        return contents(layer).property("Rectangle Path 1").property("ADBE Vector Rect Size");
    }

    function fillColor(layer) {
        return contents(layer).property("Fill 1").property("ADBE Vector Fill Color");
    }

    function addCard(comp, name, point) {
        var layer = comp.layers.addShape();
        layer.name = name;
        var group = layer.property("ADBE Root Vectors Group").addProperty("ADBE Vector Group");
        group.name = "Rectangle 1";
        var inner = group.property("ADBE Vectors Group");
        inner.addProperty("ADBE Vector Shape - Rect").property("ADBE Vector Rect Size").setValue([100, 100]);
        inner.addProperty("ADBE Vector Graphic - Fill").property("ADBE Vector Fill Color").setValue([1, 0, 0, 1]);
        transform(layer, "ADBE Anchor Point").setValue([0, 0]);
        position(layer).setValue(point);
        return layer;
    }

    function linearKeys(property, pairs) {
        for (var i = 0; i < pairs.length; i++) property.setValueAtTime(pairs[i][0], pairs[i][1]);
        for (i = 1; i <= property.numKeys; i++) {
            try {
                property.setInterpolationTypeAtKey(i, KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR);
            } catch (interpolationError) {}
        }
        return property;
    }

    // A checkbox only holds values. Ask for Hold explicitly; AE ignores or
    // refuses it when the parameter already forces the interpolation.
    function holdKeys(property, pairs) {
        for (var i = 0; i < pairs.length; i++) property.setValueAtTime(pairs[i][0], pairs[i][1]);
        for (i = 1; i <= property.numKeys; i++) {
            try {
                property.setInterpolationTypeAtKey(i, KeyframeInterpolationType.HOLD, KeyframeInterpolationType.HOLD);
            } catch (interpolationError) {}
        }
        return property;
    }

    function addEffect(layer, matchName, name) {
        var effect = layer.property("ADBE Effect Parade").addProperty(matchName);
        if (name) effect.name = name;
        return layer.property("ADBE Effect Parade").property(effect.propertyIndex);
    }

    function effectParam(layer, effectName, index) {
        return layer.property("ADBE Effect Parade").property(effectName).property(index);
    }

    // Built-in effects keep their checkbox parameters behind a display name
    // and an unstable match name, so find the parameter by its name.
    function effectParamNamed(layer, effectName, paramName) {
        var effect = layer.property("ADBE Effect Parade").property(effectName);
        assertTrue(effect, effectName + " is missing.");
        for (var i = 1; i <= effect.numProperties; i++) {
            if (effect.property(i).name === paramName) return effect.property(i);
        }
        throw new Error(effectName + " has no \"" + paramName + "\" parameter.");
    }

    // The leader plays an intro: everything ends at the layout over 0-1 s.
    function animateIntro(leader) {
        linearKeys(position(leader), [[0, [100, 400]], [1, [100, 200]]]);
        linearKeys(scale(leader), [[0, [0, 0]], [1, [100, 100]]]);
        linearKeys(opacity(leader), [[0, 0], [1, 100]]);
        linearKeys(rectSize(leader), [[0, [20, 20]], [1, [100, 100]]]);
        linearKeys(fillColor(leader), [[0, [0, 0, 1, 1]], [1, [1, 0, 0, 1]]]);
    }

    // A leader at x=100 and followers to its right, all at y=200.
    function addRow(comp, count, prefix) {
        var layers = [addCard(comp, "Leader", [100, 200])];
        for (var i = 0; i < count; i++) layers.push(addCard(comp, prefix + " " + (i + 1), [300 + i * 120, 200]));
        return layers;
    }

    function selectLayers(comp, layers) {
        for (var i = 1; i <= comp.numLayers; i++) comp.layer(i).selected = false;
        for (i = 0; i < layers.length; i++) layers[i].selected = true;
    }

    function create(comp, layers, order, loop) {
        selectLayers(comp, layers);
        return api.createRig(comp, layers, order || "left", loop || "off");
    }

    function controlValue(rig, name) {
        return api.findEffect(rig.controller, name, null).property(1);
    }

    function at(property, time) {
        return property.valueAtTime(time, false);
    }

    function ownedExpressions(layer, instanceId) {
        var list = [];
        api.walkOwnedExpressions(layer, instanceId, function (property) { list.push(property); });
        return list;
    }

    function assertNoExpressionErrors(comp) {
        for (var i = 1; i <= comp.numLayers; i++) {
            var data = api.parseRigLine(comp.layer(i).comment);
            if (!data) continue;
            var list = ownedExpressions(comp.layer(i), data.id);
            for (var p = 0; p < list.length; p++) {
                assertTrue(list[p].expressionError === "", comp.layer(i).name + " " + list[p].name +
                    " has an expression error: " + list[p].expressionError);
            }
        }
    }

    function threw(callback, shortText) {
        try {
            callback();
        } catch (error) {
            return !shortText || error.cascadeShort === shortText || errorText(error).indexOf(shortText) !== -1;
        }
        return false;
    }

    function layerState(layer) {
        var expressions = [];
        var walk = function (group) {
            for (var i = 1; i <= group.numProperties; i++) {
                var property = group.property(i);
                if (property.propertyType === PropertyType.PROPERTY) {
                    try { if (property.canSetExpression) expressions.push(property.expression); } catch (error) {}
                } else {
                    walk(property);
                }
            }
        };
        walk(layer);
        return layer.comment + "|" + layer.property("ADBE Effect Parade").numProperties + "|" + expressions.join("|");
    }

    function projectState(comp) {
        var text = comp.numLayers + "#";
        for (var i = 1; i <= comp.numLayers; i++) text += layerState(comp.layer(i)) + "#";
        return text;
    }

    // ---------- Tests ----------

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

        test("Create makes one source-free Guide Shape controller", function () {
            var comp = makeFixture("Create_Default");
            var layers = addRow(comp, 2, "Card");
            animateIntro(layers[0]);
            var items = app.project.numItems;
            var rig = create(comp, layers);
            assertTrue(rig.controller instanceof ShapeLayer && rig.controller.guideLayer, "Controls is not a guide Shape layer.");
            assertTrue(app.project.numItems === items, "Create added a Project panel item.");
            assertNear(controlValue(rig, "Delay").value, 4, 0.001, "Delay default");
            assertTrue(controlValue(rig, "Leader").value === layers[0].index, "Leader control points at the leader.");
            assertTrue(controlValue(rig, "Start at layout").value === 0, "An intro is detected as ending at the layout.");
            assertTrue(rig.wired === 5 && rig.count === 3, "Create wired " + rig.wired + " properties on " + rig.count + " layers.");
            for (var i = 0; i < layers.length; i++) {
                assertTrue(api.findEffect(layers[i], "Cascade Link", "ADBE Layer Control"), layers[i].name + " has no Cascade Link.");
            }
        });

        test("Followers copy the leader's change and end on their own layout", function () {
            var comp = makeFixture("Intro_Copy");
            var layers = addRow(comp, 2, "Card");
            animateIntro(layers[0]);
            create(comp, layers);
            var card = layers[1];
            assertNear(at(position(card), 0), [300, 400], 0.1, "Card starts displaced by the leader's change.");
            assertNear(at(position(card), DELAY + 0.5), [300, 300], 0.1, "Card copies the leader's change mid-way.");
            assertNear(at(position(card), 3), [300, 200], 0.1, "Card ends on its layout.");
            assertNear(at(rectSize(card), DELAY + 0.5), [60, 60], 0.1, "Rectangle Size is proportional.");
            assertNear(at(fillColor(card), DELAY + 0.5), [0.5, 0, 0.5, 1], 0.01, "Fill color is exact.");
            assertNear(at(position(layers[0]), 0.5), [100, 300], 0.1, "The leader still plays its own keys.");
            assertNoExpressionErrors(comp);
        });

        test("Each follower starts Delay frames after the previous one", function () {
            var comp = makeFixture("Delay_Stagger");
            var layers = addRow(comp, 3, "Card");
            animateIntro(layers[0]);
            var rig = create(comp, layers);
            for (var i = 1; i < layers.length; i++) {
                assertNear(at(position(layers[i]), i * DELAY + 0.5)[1], 300, 0.1, layers[i].name + " is not offset by its step.");
            }
            controlValue(rig, "Delay").setValue(10);
            assertNear(at(position(layers[2]), 2 * 10 / FPS + 0.5)[1], 300, 0.1, "Delay changes take effect live.");
        });

        test("Proportional Opacity and Scale keep each follower's own value", function () {
            var comp = makeFixture("Proportional");
            var layers = addRow(comp, 1, "Card");
            animateIntro(layers[0]);
            opacity(layers[1]).setValue(50);
            scale(layers[1]).setValue([50, 50]);
            create(comp, layers);
            assertNear(at(opacity(layers[1]), DELAY), 0, 0.1, "A 50% follower fades from 0.");
            assertNear(at(opacity(layers[1]), DELAY + 0.5), 25, 0.1, "A 50% follower fades 0 to 50.");
            assertNear(at(opacity(layers[1]), 3), 50, 0.1, "A 50% follower ends at 50.");
            assertNear(at(scale(layers[1]), DELAY + 0.5), [25, 25], 0.1, "Scale grows to the follower's own size.");
        });

        test("A leader keyed in reverse is detected as starting at the layout", function () {
            var comp = makeFixture("Outro_Detect");
            var layers = addRow(comp, 2, "Card");
            linearKeys(position(layers[0]), [[0, [100, 200]], [1, [100, 400]]]);
            linearKeys(opacity(layers[0]), [[0, 100], [1, 0]]);
            var rig = create(comp, layers);
            assertTrue(rig.startAtLayout && controlValue(rig, "Start at layout").value === 1, "The outro was not detected.");
            assertNear(at(position(layers[1]), DELAY), [300, 200], 0.1, "The outro starts at the layout.");
            assertNear(at(position(layers[1]), 3), [300, 400], 0.1, "The outro ends displaced.");
        });

        test("Toggling Start at layout flips the pose live", function () {
            var comp = makeFixture("Layout_Toggle");
            var layers = addRow(comp, 1, "Card");
            animateIntro(layers[0]);
            var rig = create(comp, layers);
            controlValue(rig, "Start at layout").setValue(1);
            assertNear(at(position(layers[1]), DELAY), [300, 200], 0.1, "Start at layout did not start at the layout.");
            assertNear(at(position(layers[1]), 3), [300, 0], 0.1, "Start at layout did not end displaced.");
            assertNoExpressionErrors(comp);
        });

        test("Effects, checkbox, dropdown, and Trim Paths are copied", function () {
            var comp = makeFixture("Effects");
            var layers = addRow(comp, 1, "Card");
            for (var i = 0; i < layers.length; i++) {
                addEffect(layers[i], "ADBE Gaussian Blur 2", "Gaussian Blur");
                addEffect(layers[i], "ADBE Glo2", "Glow");
                addEffect(layers[i], "ADBE Drop Shadow", "Drop Shadow");
                addEffect(layers[i], "ADBE Tint", "Tint");
                addEffect(layers[i], "ADBE Geometry2", "Transform");
                addEffect(layers[i], "ADBE Checkbox Control", "Check");
                addEffect(layers[i], "ADBE Dropdown Control", "Menu");
                contents(layers[i]).addProperty("ADBE Vector Filter - Trim");
            }
            var leader = layers[0];
            var card = layers[1];
            var transformPosition = effectParam(leader, "Transform", 2);
            assertTrue(transformPosition.propertyValueType === PropertyValueType.TwoD_SPATIAL,
                "Transform effect parameter 2 is not its Position.");
            linearKeys(effectParam(leader, "Gaussian Blur", 1), [[0, 30], [1, 0]]);
            linearKeys(effectParam(leader, "Glow", 3), [[0, 50], [1, 10]]);
            linearKeys(effectParam(leader, "Drop Shadow", 4), [[0, 40], [1, 0]]);
            linearKeys(effectParam(leader, "Drop Shadow", 1), [[0, [0, 0, 1, 1]], [1, [0, 0, 0, 1]]]);
            linearKeys(effectParam(leader, "Tint", 3), [[0, 100], [1, 0]]);
            // Tint's own Amount defaults to 100; start the follower at 0.
            effectParam(card, "Tint", 3).setValue(0);
            var cardTransformStart = effectParam(card, "Transform", 2).value;
            var leaderTransformEnd = transformPosition.value;
            linearKeys(transformPosition, [[0, [leaderTransformEnd[0], leaderTransformEnd[1] + 100]], [1, leaderTransformEnd]]);
            effectParam(leader, "Check", 1).setValueAtTime(0, 0);
            effectParam(leader, "Check", 1).setValueAtTime(0.5, 1);
            effectParam(leader, "Menu", 1).setValueAtTime(0, 1);
            effectParam(leader, "Menu", 1).setValueAtTime(0.5, 2);
            var trimEnd = contents(leader).property("Trim Paths 1").property("ADBE Vector Trim End");
            linearKeys(trimEnd, [[0, 0], [1, 100]]);
            var rig = create(comp, layers);
            assertTrue(rig.skipped.length === 0, "Skipped: " + rig.skipped.join(" / "));
            var mid = DELAY + 0.5;
            assertNear(at(effectParam(card, "Gaussian Blur", 1), mid), at(effectParam(card, "Gaussian Blur", 1), 3) + 15, 0.1,
                "Gaussian Blur");
            assertNear(at(effectParam(card, "Glow", 3), mid), at(effectParam(card, "Glow", 3), 3) + 20, 0.1, "Glow Radius");
            assertNear(at(effectParam(card, "Drop Shadow", 4), mid), at(effectParam(card, "Drop Shadow", 4), 3) + 20, 0.1, "Drop Shadow Distance");
            assertNear(at(effectParam(card, "Drop Shadow", 1), mid), [0, 0, 0.5, 1], 0.01, "Drop Shadow Color");
            assertNear(at(effectParam(card, "Tint", 3), mid), 50, 0.1, "Tint Amount");
            assertNear(at(effectParam(card, "Transform", 2), mid), [cardTransformStart[0], cardTransformStart[1] + 50], 0.1,
                "Transform effect Position");
            assertNear(at(effectParam(card, "Check", 1), DELAY + 0.4), 0, 0.001, "Checkbox before its change");
            assertNear(at(effectParam(card, "Check", 1), DELAY + 0.6), 1, 0.001, "Checkbox after its change");
            assertNear(at(effectParam(card, "Menu", 1), DELAY + 0.6), 2, 0.001, "Dropdown Menu");
            assertNear(at(contents(card).property("Trim Paths 1").property("ADBE Vector Trim End"), mid), 50, 0.1, "Trim Paths End");
            assertNoExpressionErrors(comp);
        });

        // Cascade tells a checkbox from another one-dimensional parameter by
        // its Hold-only keys. Built-in effects keep their checkboxes behind a
        // display name, so this checks that the rule reaches them too.
        test("Hold keys on checkboxes built into other effects are copied", function () {
            var comp = makeFixture("Effect_Checkboxes");
            var layers = addRow(comp, 1, "Card");
            for (var i = 0; i < layers.length; i++) {
                addEffect(layers[i], "ADBE Gaussian Blur 2", "Gaussian Blur");
                addEffect(layers[i], "ADBE Drop Shadow", "Drop Shadow");
            }
            var leader = layers[0];
            var card = layers[1];
            animateIntro(leader);
            var leaderEdgePixels = effectParamNamed(leader, "Gaussian Blur", "Repeat Edge Pixels");
            var leaderShadowOnly = effectParamNamed(leader, "Drop Shadow", "Shadow Only");
            assertTrue(leaderEdgePixels.propertyValueType === PropertyValueType.OneD,
                "Repeat Edge Pixels is not one-dimensional but " + leaderEdgePixels.propertyValueType + ".");
            assertTrue(leaderShadowOnly.propertyValueType === PropertyValueType.OneD,
                "Shadow Only is not one-dimensional but " + leaderShadowOnly.propertyValueType + ".");
            holdKeys(leaderEdgePixels, [[0, 0], [0.5, 1]]);
            holdKeys(leaderShadowOnly, [[0, 0], [0.5, 1]]);
            // The follower starts at 1, unlike the leader: an exact (Hold) copy
            // still reads 0 then 1, an additive one would not.
            effectParamNamed(card, "Gaussian Blur", "Repeat Edge Pixels").setValue(1);
            effectParamNamed(card, "Drop Shadow", "Shadow Only").setValue(1);
            var rig = create(comp, layers);
            assertTrue(rig.skipped.length === 0, "Skipped: " + rig.skipped.join(" / "));
            assertTrue(controlValue(rig, "Start at layout").value === 0,
                "The intro was not detected as ending at the layout.");
            var edgePixels = effectParamNamed(card, "Gaussian Blur", "Repeat Edge Pixels");
            var shadowOnly = effectParamNamed(card, "Drop Shadow", "Shadow Only");
            assertNear(at(edgePixels, DELAY + 0.4), 0, 0.001, "Repeat Edge Pixels before its change");
            assertNear(at(edgePixels, DELAY + 0.6), 1, 0.001, "Repeat Edge Pixels after its change");
            assertNear(at(shadowOnly, DELAY + 0.4), 0, 0.001, "Shadow Only before its change");
            assertNear(at(shadowOnly, DELAY + 0.6), 1, 0.001, "Shadow Only after its change");
            assertTrue(api.expressionOwnedBy(edgePixels.expression, rig.instanceId) &&
                edgePixels.expression.indexOf("// hold") !== -1, "Repeat Edge Pixels is not copied as Hold.");
            assertTrue(api.expressionOwnedBy(shadowOnly.expression, rig.instanceId) &&
                shadowOnly.expression.indexOf("// hold") !== -1, "Shadow Only is not copied as Hold.");
            assertNoExpressionErrors(comp);
        });

        test("Wave repeats each layer seamlessly and loops the leader", function () {
            var comp = makeFixture("Wave");
            var layers = addRow(comp, 2, "Card");
            animateIntro(layers[0]);
            create(comp, layers, "left", "wave");
            for (var i = 0; i < layers.length; i++) {
                for (var t = 0.1; t < 1; t += 0.3) {
                    assertNear(at(position(layers[i]), t + 2), at(position(layers[i]), t + 1), 0.1,
                        layers[i].name + " is not periodic at " + t);
                }
            }
            assertNear(at(position(layers[0]), 1.25), [100, 350], 0.1, "The leader loops with the followers.");
            assertNear(at(position(layers[1]), 0.04), at(position(layers[1]), 1.04), 0.1, "Wave is running at the comp start.");
            assertNoExpressionErrors(comp);
        });

        test("Seq replays the whole sequence one Delay after the last layer", function () {
            var comp = makeFixture("Seq");
            var layers = addRow(comp, 2, "Card");
            animateIntro(layers[0]);
            create(comp, layers, "left", "seq");
            var cycle = 1 + 3 * DELAY;
            for (var i = 0; i < layers.length; i++) {
                for (var t = 0.1; t < cycle; t += 0.25) {
                    assertNear(at(position(layers[i]), t + cycle), at(position(layers[i]), t), 0.1,
                        layers[i].name + " is not periodic at " + t);
                }
            }
            assertNear(at(position(layers[2]), cycle - 0.02), [420, 200], 0.1, "The last layer finishes before the restart.");
            assertNear(at(position(layers[1]), cycle + 0.02), [300, 400], 0.1, "Every layer restarts together.");
        });

        test("Properties with different key ranges share one loop range", function () {
            var comp = makeFixture("Shared_Range");
            var layers = addRow(comp, 1, "Card");
            linearKeys(position(layers[0]), [[0, [100, 400]], [1, [100, 200]]]);
            linearKeys(opacity(layers[0]), [[0, 0], [0.5, 100]]);
            create(comp, layers, "left", "wave");
            assertNear(at(opacity(layers[0]), 0.75), 100, 0.1, "Short properties hold inside the range.");
            assertNear(at(opacity(layers[0]), 1.25), 50, 0.1, "Short properties loop on the shared range.");
            assertNear(at(opacity(layers[1]), DELAY + 1.25), 50, 0.1, "Followers loop on the shared range.");
        });

        test("A disabled leader expression survives Create and Remove", function () {
            var comp = makeFixture("Leader_Disabled_Expression");
            var layers = addRow(comp, 1, "Card");
            linearKeys(position(layers[0]), [[0, [100, 400]], [1, [100, 200]]]);
            position(layers[0]).expression = "loopOut(\"pingpong\")";
            position(layers[0]).expressionEnabled = false;
            var rig = create(comp, layers, "left", "wave");
            assertTrue(position(layers[0]).expression === "loopOut(\"pingpong\")", "Create replaced the disabled leader expression.");
            api.removeRig(comp, rig.instanceId);
            assertTrue(position(layers[0]).expression === "loopOut(\"pingpong\")", "Remove cleared the disabled leader expression.");
        });

        test("Bake samples a follower whose rig line was edited away", function () {
            var comp = makeFixture("Bake_Stripped");
            var layers = addRow(comp, 2, "Card");
            animateIntro(layers[0]);
            var rig = create(comp, layers, "left", "off");
            var samples = [0.3, 0.6, 1, 1.4, 2];
            var expected = [];
            for (var i = 0; i < samples.length; i++) expected.push(at(position(layers[1]), samples[i]));
            layers[1].comment = "";
            var result = api.bakeRig(comp, rig.instanceId);
            assertTrue(result.keys > 0, "Bake wrote no keys.");
            assertTrue(ownedExpressions(layers[1], rig.instanceId).length === 0, "Bake kept the follower's expressions.");
            assertTrue(position(layers[1]).numKeys >= 2, "The stripped follower was cleared without keys.");
            for (i = 0; i < samples.length; i++) {
                assertNear(at(position(layers[1]), samples[i]), expected[i], 0.1, "Baked stripped follower at " + samples[i]);
            }
        });

        test("A leader user expression is kept and copied without Cascade looping", function () {
            var comp = makeFixture("Leader_User_Expression");
            var layers = addRow(comp, 1, "Card");
            linearKeys(position(layers[0]), [[0, [100, 400]], [1, [100, 200]]]);
            position(layers[0]).expression = "loopOut(\"pingpong\")";
            var rig = create(comp, layers, "left", "wave");
            assertTrue(position(layers[0]).expression === "loopOut(\"pingpong\")", "The leader's expression was replaced.");
            assertTrue(rig.skipped.join("|").indexOf("without Cascade looping") !== -1, "The tooltip does not explain the copy.");
            assertNear(at(position(layers[1]), DELAY + 1.5), [300, 300], 0.1, "The follower does not copy the pingpong result.");
        });

        test("Unsupported and unmatched properties are skipped and unchanged", function () {
            var comp = makeFixture("Skipped");
            var layers = addRow(comp, 2, "Card");
            animateIntro(layers[0]);
            addEffect(layers[0], "ADBE Gaussian Blur 2", "Gaussian Blur");
            linearKeys(effectParam(layers[0], "Gaussian Blur", 1), [[0, 30], [1, 0]]);
            opacity(layers[2]).expression = "50";
            var rig = create(comp, layers);
            var skipped = rig.skipped.join("|");
            assertTrue(skipped.indexOf("Blurriness: no match") !== -1, "The missing effect was not reported: " + skipped);
            assertTrue(skipped.indexOf("Opacity: has its own expression") !== -1, "The user expression was not reported.");
            assertTrue(opacity(layers[2]).expression === "50", "A user expression was overwritten.");
            assertNoExpressionErrors(comp);
        });

        test("Shape paths are skipped and the path stays unchanged", function () {
            var comp = makeFixture("Path_Skipped");
            var layers = addRow(comp, 1, "Card");
            linearKeys(position(layers[0]), [[0, [100, 400]], [1, [100, 200]]]);
            var pathGroup = contents(layers[0]).addProperty("ADBE Vector Shape - Group");
            var shapeA = new Shape();
            shapeA.vertices = [[0, 0], [10, 0], [10, 10]];
            shapeA.closed = true;
            var shapeB = new Shape();
            shapeB.vertices = [[0, 0], [20, 0], [20, 20]];
            shapeB.closed = true;
            pathGroup.property("ADBE Vector Shape").setValueAtTime(0, shapeA);
            pathGroup.property("ADBE Vector Shape").setValueAtTime(1, shapeB);
            var rig = create(comp, layers);
            assertTrue(rig.skipped.join("|").indexOf("not copied") !== -1, "The path was not reported as skipped.");
            assertTrue(rig.wired === 1, "Only Position should be wired.");
        });

        test("Separated Position works in both directions", function () {
            var comp = makeFixture("Separated");
            var layers = addRow(comp, 1, "Card");
            position(layers[0]).dimensionsSeparated = true;
            linearKeys(transform(layers[0], "ADBE Position_1"), [[0, 400], [1, 200]]);
            create(comp, layers);
            assertNear(at(position(layers[1]), DELAY + 0.5), [300, 300], 0.1, "A separated leader drives a combined follower.");
            var comp2 = makeFixture("Separated_Follower");
            currentFixture = comp2;
            var layers2 = addRow(comp2, 1, "Card");
            linearKeys(position(layers2[0]), [[0, [100, 400]], [1, [100, 200]]]);
            position(layers2[1]).dimensionsSeparated = true;
            create(comp2, layers2);
            assertNear(at(transform(layers2[1], "ADBE Position_1"), DELAY + 0.5), 300, 0.1,
                "A combined leader drives a separated follower.");
            assertNear(at(transform(layers2[1], "ADBE Position_0"), DELAY + 0.5), 300, 0.1, "Separated X keeps its value.");
            assertNoExpressionErrors(comp2);
            comp.remove();
        });

        test("A 3D leader drives 2D followers with X and Y only", function () {
            var comp = makeFixture("ThreeD");
            var layers = addRow(comp, 1, "Card");
            layers[0].threeDLayer = true;
            linearKeys(position(layers[0]), [[0, [100, 400, 50]], [1, [100, 200, 0]]]);
            create(comp, layers);
            var value = at(position(layers[1]), DELAY + 0.5);
            assertNear(value, [300, 300], 0.1, "A 2D follower copies X and Y.");
            assertNoExpressionErrors(comp);
        });

        test("Update wires new keys, unwires lost keys, and keeps Delay", function () {
            var comp = makeFixture("Update_Rescan");
            var layers = addRow(comp, 1, "Card");
            linearKeys(position(layers[0]), [[0, [100, 400]], [1, [100, 200]]]);
            var rig = create(comp, layers);
            controlValue(rig, "Delay").setValueAtTime(0, 2);
            controlValue(rig, "Delay").setValueAtTime(2, 6);
            linearKeys(opacity(layers[0]), [[0, 0], [1, 100]]);
            while (position(layers[0]).numKeys > 0) position(layers[0]).removeKey(1);
            var result = api.updateRig(comp, rig.instanceId, "left", "off", []);
            assertTrue(result.wired === 1, "Update wired " + result.wired + " properties.");
            assertTrue(api.expressionOwnedBy(opacity(layers[1]).expression, rig.instanceId), "The newly keyed property was not wired.");
            assertTrue(position(layers[1]).expression === "", "The property that lost its keys is still wired.");
            assertTrue(controlValue(rig, "Delay").numKeys === 2, "Update removed the Delay keys.");
        });

        test("Update adds selected layers and applies Loop", function () {
            var comp = makeFixture("Update_Add");
            var layers = addRow(comp, 2, "Card");
            animateIntro(layers[0]);
            var rig = create(comp, layers.slice(0, 2));
            var extra = layers[2];
            var result = api.updateRig(comp, rig.instanceId, "left", "wave", [extra]);
            assertTrue(result.count === 3, "Update did not add the extra layer.");
            assertTrue(api.parseRigLine(extra.comment).id === rig.instanceId, "The extra layer has no rig metadata.");
            assertTrue(ownedExpressions(layers[0], rig.instanceId).length === 5, "Loop did not give the leader loop expressions.");
            api.updateRig(comp, rig.instanceId, "left", "off", []);
            assertTrue(ownedExpressions(layers[0], rig.instanceId).length === 0, "Loop Off kept the leader's loop expressions.");
            assertNoExpressionErrors(comp);
        });

        test("Re-pointing Leader is live and Update recomputes it", function () {
            var comp = makeFixture("Repoint_Leader");
            var layers = addRow(comp, 2, "Card");
            linearKeys(position(layers[0]), [[0, [100, 400]], [1, [100, 200]]]);
            var rig = create(comp, layers);
            var other = addCard(comp, "Other Leader", [100, 100]);
            linearKeys(position(other), [[0, [100, 300]], [1, [100, 100]]]);
            controlValue(rig, "Leader").setValue(other.index);
            assertNear(at(position(layers[1]), DELAY + 0.5), [300, 300], 0.1, "The re-pointed leader is not live.");
            var result = api.updateRig(comp, rig.instanceId, "leader", "off", []);
            assertTrue(result.count === 4 && result.leader.name === "Other Leader", "Update did not adopt the new leader.");
            assertNoExpressionErrors(comp);
        });

        test("Random order is kept across Update", function () {
            var comp = makeFixture("Random_Kept");
            var layers = addRow(comp, 4, "Card");
            animateIntro(layers[0]);
            var rig = create(comp, layers, "random", "off");
            var before = [];
            for (var i = 0; i < layers.length; i++) before.push(api.parseRigLine(layers[i].comment).step);
            api.updateRig(comp, rig.instanceId, "random", "wave", []);
            for (i = 0; i < layers.length; i++) {
                assertTrue(api.parseRigLine(layers[i].comment).step === before[i], "Random steps changed on Update.");
            }
        });

        test("Update refuses an edited Cascade Link atomically", function () {
            var comp = makeFixture("Update_Edited_Link");
            var layers = addRow(comp, 2, "Card");
            animateIntro(layers[0]);
            var rig = create(comp, layers);
            api.findEffect(layers[1], "Cascade Link", null).property(1).setValue(layers[2].index);
            var state = projectState(comp);
            assertTrue(threw(function () { api.updateRig(comp, rig.instanceId, "right", "wave", []); }, "Rig is incomplete."),
                "Update accepted an edited link.");
            assertTrue(projectState(comp) === state, "A refused Update changed the project.");
        });

        test("Update refuses duplicate Cascade Links atomically", function () {
            var comp = makeFixture("Update_Duplicate_Link");
            var layers = addRow(comp, 1, "Card");
            animateIntro(layers[0]);
            var rig = create(comp, layers);
            addEffect(layers[1], "ADBE Layer Control", "Cascade Link");
            var state = projectState(comp);
            assertTrue(threw(function () { api.updateRig(comp, rig.instanceId, "left", "off", []); }, "Rig is incomplete."),
                "Update accepted duplicate links.");
            assertTrue(projectState(comp) === state, "A refused Update changed the project.");
        });

        test("A forced Create failure rolls back completely", function () {
            var comp = makeFixture("Create_Rollback");
            var layers = addRow(comp, 2, "Card");
            animateIntro(layers[0]);
            layers[1].comment = "User note";
            var state = projectState(comp);
            $.global.__CASCADE_TEST_FAIL__ = "Create Cascade";
            assertTrue(threw(function () { create(comp, layers); }, "Forced test failure."), "The forced failure did not throw.");
            assertTrue(projectState(comp) === state, "A failed Create left changes behind.");
        });

        test("A forced Update failure rolls back completely", function () {
            var comp = makeFixture("Update_Rollback");
            var layers = addRow(comp, 2, "Card");
            linearKeys(position(layers[0]), [[0, [100, 400]], [1, [100, 200]]]);
            var rig = create(comp, layers);
            linearKeys(opacity(layers[0]), [[0, 0], [1, 100]]);
            var extra = addCard(comp, "Extra", [900, 200]);
            var state = projectState(comp);
            $.global.__CASCADE_TEST_FAIL__ = "Update Cascade";
            assertTrue(threw(function () { api.updateRig(comp, rig.instanceId, "right", "seq", [extra]); }, "Forced test failure."),
                "The forced failure did not throw.");
            assertTrue(projectState(comp) === state, "A failed Update left changes behind.");
        });

        test("Bake writes reduced keys that match the live result", function () {
            var comp = makeFixture("Bake");
            var layers = addRow(comp, 2, "Card");
            animateIntro(layers[0]);
            var rig = create(comp, layers, "left", "wave");
            // Baked keys are exact on frames; Wave jumps between two frames.
            var samples = [0, 0.28, 0.76, 1.4, 2.2, 3];
            var expected = [];
            for (var i = 0; i < samples.length; i++) {
                expected.push([at(position(layers[0]), samples[i]), at(position(layers[2]), samples[i]),
                    at(fillColor(layers[2]), samples[i])]);
            }
            var result = api.bakeRig(comp, rig.instanceId);
            assertTrue(result.keys > 0, "Bake wrote no keys.");
            assertTrue(api.findController(comp, rig.instanceId) === null && comp.numLayers === 3, "Bake kept the live rig.");
            assertTrue(position(layers[2]).expression === "" && position(layers[0]).expression === "", "Bake kept expressions.");
            for (i = 0; i < samples.length; i++) {
                assertNear(at(position(layers[0]), samples[i]), expected[i][0], 0.1, "Baked leader loop at " + samples[i]);
                assertNear(at(position(layers[2]), samples[i]), expected[i][1], 0.1, "Baked follower at " + samples[i]);
                assertNear(at(fillColor(layers[2]), samples[i]), expected[i][2], 0.01, "Baked color at " + samples[i]);
            }
            assertTrue(position(layers[2]).numKeys < 76, "Bake did not reduce keys.");
        });

        test("Bake keeps keys outside the work area and bakes checkboxes as Hold", function () {
            var comp = makeFixture("Bake_Hold");
            var layers = addRow(comp, 1, "Card");
            addEffect(layers[0], "ADBE Checkbox Control", "Check");
            addEffect(layers[1], "ADBE Checkbox Control", "Check");
            linearKeys(position(layers[0]), [[0, [100, 400]], [1, [100, 200]]]);
            effectParam(layers[0], "Check", 1).setValueAtTime(0, 0);
            effectParam(layers[0], "Check", 1).setValueAtTime(0.5, 1);
            position(layers[1]).setValueAtTime(5, [300, 200]);
            position(layers[1]).setValueAtTime(6, [300, 250]);
            var rig = create(comp, layers);
            api.bakeRig(comp, rig.instanceId);
            var check = effectParam(layers[1], "Check", 1);
            assertTrue(check.numKeys >= 2, "The checkbox was not baked.");
            assertTrue(check.keyOutInterpolationType(1) === KeyframeInterpolationType.HOLD, "The checkbox was not baked as Hold.");
            assertNear(at(position(layers[1]), 6), [300, 250], 0.1, "Bake removed a key outside the work area.");
        });

        test("Remove restores the original layers and cleans up", function () {
            var comp = makeFixture("Remove");
            var layers = addRow(comp, 2, "Card");
            animateIntro(layers[0]);
            layers[1].comment = "User note";
            var rig = create(comp, layers, "left", "wave");
            var result = api.removeRig(comp, rig.instanceId);
            assertTrue(result.layers === 3 && comp.numLayers === 3, "Remove did not remove the controller.");
            for (var i = 0; i < layers.length; i++) {
                assertTrue(ownedExpressions(layers[i], rig.instanceId).length === 0, layers[i].name + " kept an expression.");
                assertTrue(api.findEffect(layers[i], "Cascade Link", null) === null, layers[i].name + " kept its link.");
                assertTrue(api.parseRigLine(layers[i].comment) === null, layers[i].name + " kept its metadata.");
            }
            assertTrue(layers[1].comment === "User note", "Remove changed the user comment.");
            assertTrue(position(layers[0]).numKeys === 2, "Remove changed the leader's keys.");
            assertNear(at(position(layers[1]), 0), [300, 200], 0.1, "The follower is back at its own value.");
        });

        test("Remove keeps Controls when the user added content", function () {
            var comp = makeFixture("Remove_User_Content");
            var layers = addRow(comp, 1, "Card");
            animateIntro(layers[0]);
            var rig = create(comp, layers);
            addEffect(rig.controller, "ADBE Slider Control", "My Slider");
            var result = api.removeRig(comp, rig.instanceId);
            assertTrue(result.controlsKept === 1 && comp.numLayers === 3, "Remove deleted Controls with user content.");
            assertTrue(api.parseRigLine(rig.controller.comment) === null, "Kept Controls still has metadata.");
        });

        test("Missing controller or leader falls back without expression errors", function () {
            var comp = makeFixture("Fallbacks");
            var layers = addRow(comp, 2, "Card");
            animateIntro(layers[0]);
            var rig = create(comp, layers);
            layers[0].remove();
            assertNear(at(position(layers[1]), 0), [300, 200], 0.1, "A deleted leader did not fall back.");
            assertNoExpressionErrors(comp);
            rig.controller.remove();
            assertNear(at(position(layers[2]), 0), [420, 200], 0.1, "A deleted controller did not fall back.");
            assertTrue(position(layers[2]).expressionError === "", position(layers[2]).expressionError);
        });

        test("Create refusals change nothing", function () {
            var comp = makeFixture("Refusals");
            var layers = addRow(comp, 2, "Card");
            var state = projectState(comp);
            assertTrue(threw(function () { create(comp, [layers[0]]); }, "Select 2+ layers."), "One layer was accepted.");
            assertTrue(threw(function () { create(comp, layers); }, "Animate one layer first."), "Unanimated layers were accepted.");
            linearKeys(position(layers[0]), [[0, [100, 400]], [1, [100, 200]]]);
            state = projectState(comp);
            layers[1].locked = true;
            assertTrue(threw(function () { create(comp, layers); }, "Card 1 is locked."), "A locked layer was accepted.");
            layers[1].locked = false;
            var camera = comp.layers.addCamera("Camera", [480, 270]);
            assertTrue(threw(function () { create(comp, [layers[0], camera]); }, "Cameras and lights cannot join."),
                "A camera was accepted.");
            camera.remove();
            assertTrue(projectState(comp) === state, "A refused Create changed the project.");
        });

        test("Old Cascade rigs are never adopted or changed", function () {
            var comp = makeFixture("Old_Rig");
            var layers = addRow(comp, 1, "Card");
            animateIntro(layers[0]);
            layers[1].comment = "CascadeRig:v8;id=old;role=target;step=0;";
            position(layers[1]).expression = "// Cascade:v8:old:y\nvalue + [0, 10];";
            var state = projectState(comp);
            assertTrue(threw(function () { create(comp, layers); }, "Old Cascade found."), "An old rig was adopted.");
            selectLayers(comp, [layers[1]]);
            assertTrue(api.selectionContext(comp).mode === "old", "The panel would not show Old Cascade found.");
            assertTrue(projectState(comp) === state, "The old rig was changed.");
        });

        test("Two rigs in one comp stay independent", function () {
            var comp = makeFixture("Two_Rigs");
            var first = addRow(comp, 1, "First");
            var second = [addCard(comp, "Leader B", [100, 400]), addCard(comp, "Second 1", [300, 400])];
            animateIntro(first[0]);
            linearKeys(opacity(second[0]), [[0, 0], [1, 100]]);
            var rigA = create(comp, first);
            var rigB = create(comp, second);
            assertTrue(rigA.instanceId !== rigB.instanceId, "The rigs share an ID.");
            api.removeRig(comp, rigA.instanceId);
            assertTrue(api.expressionOwnedBy(opacity(second[1]).expression, rigB.instanceId), "Removing one rig changed the other.");
            assertTrue(api.validateRig(comp, rigB.instanceId, true).members.length === 2, "The second rig is incomplete.");
        });

        test("Panel buttons stay enabled and refusals change nothing", function () {
            var comp = makeFixture("Panel_Refusals");
            comp.openInViewer();
            var layers = addRow(comp, 1, "Card");
            var win = new Window("palette", "Cascade Panel Test");
            var ui = api.buildPanel(win);
            selectLayers(comp, [layers[0]]);
            ui.refresh();
            assertTrue(ui.statusLeader.text === "Select 2+ layers.", "Status: " + ui.statusLeader.text);
            assertTrue(ui.actionButton.enabled && ui.bakeButton.enabled && ui.removeButton.enabled, "A button was disabled.");
            var state = projectState(comp);
            ui.actionButton.notify("onClick");
            ui.removeButton.notify("onClick");
            assertTrue(ui.statusLeader.text === "Select one Cascade.", "Remove did not refuse: " + ui.statusLeader.text);
            selectLayers(comp, layers);
            ui.refresh();
            assertTrue(ui.statusLeader.text === "Animate one layer first.", "Status: " + ui.statusLeader.text);
            ui.actionButton.notify("onClick");
            assertTrue(projectState(comp) === state, "A refused panel click changed the project.");
            win.close();
        });

        test("Panel Create, Update, and Remove report results", function () {
            var comp = makeFixture("Panel_Flow");
            comp.openInViewer();
            var layers = addRow(comp, 2, "Card");
            animateIntro(layers[0]);
            var win = new Window("palette", "Cascade Panel Test");
            var ui = api.buildPanel(win);
            selectLayers(comp, layers);
            ui.refresh();
            assertTrue(ui.statusLeader.text === "Leader: Leader", "Status: " + ui.statusLeader.text);
            assertTrue(ui.statusCounts.text === "5 properties \u00B7 3 layers ready.", "Counts: " + ui.statusCounts.text);
            ui.actionButton.notify("onClick");
            assertTrue(ui.statusCounts.text === "3 layers created.", "Create result: " + ui.statusCounts.text);
            ui.refresh();
            assertTrue(ui.actionButton.text === "Update", "The rig selection did not show Update.");
            ui.loopDropdown.selection = 1;
            ui.actionButton.notify("onClick");
            assertTrue(ui.statusCounts.text === "3 layers updated.", "Update result: " + ui.statusCounts.text);
            ui.orderDropdown.selection = 0;
            ui.gridDropdown.selection = 1;
            ui.gapsDropdown.selection = 2;
            ui.actionButton.notify("onClick");
            assertTrue(ui.statusCounts.text === "3 layers updated.", "Grid result: " + ui.statusCounts.text);
            assertTrue(ui.statusCounts.helpTip.indexOf("Grid: 3 columns, 1 row.") >= 0, "Tooltip: " + ui.statusCounts.helpTip);
            var second = new Window("palette", "Cascade Panel Test");
            var reopened = api.buildPanel(second);
            assertTrue(reopened.gridDropdown.selection.text === "On" && reopened.gapsDropdown.selection.text === "Shrinking",
                "Selecting the rig did not show its Grid and Gaps.");
            second.close();
            ui.removeButton.notify("onClick");
            assertTrue(ui.statusLeader.text === "3 layers removed.", "Remove result: " + ui.statusLeader.text);
            assertTrue(comp.numLayers === 3, "Remove left the controller.");
            win.close();
        });

        test("Panel fits narrow and wide widths", function () {
            var comp = makeFixture("Panel_Layout");
            comp.openInViewer();
            var layers = addRow(comp, 2, "Card");
            animateIntro(layers[0]);
            selectLayers(comp, layers);
            var widths = [180, 360];
            for (var i = 0; i < widths.length; i++) {
                var win = new Window("palette", "Cascade Panel Test", undefined, { resizeable: true });
                var ui = api.buildPanel(win);
                ui.refresh();
                // The longest labels show truncation.
                ui.gridDropdown.selection = 2;
                ui.gapsDropdown.selection = 3;
                win.layout.layout(true);
                // Resize the way a docked panel does.
                win.size = [widths[i], win.size.height];
                win.layout.resize();
                assertTrue(win.size.width >= widths[i] - 2, "The test window is " + win.size.width + " wide, not " + widths[i] + ".");
                assertTrue(ui.actionButton.size.width >= win.size.width - 40, "Create is " + ui.actionButton.size.width +
                    " wide in a " + win.size.width + " panel.");
                if (unattended && $.global.AE_SELFTEST.keepOpen) {
                    $.global.AE_SELFTEST.keepOpen(win, "panel-" + widths[i]);
                } else {
                    win.close();
                }
            }
        });

        assertTrue(testsRun === EXPECTED_TESTS, "Expected " + EXPECTED_TESTS + " tests but ran " + testsRun + ".");
    } catch (fatalError) {
        failed++;
        results.push("FAIL FATAL - " + errorText(fatalError));
        failures.push("FAIL FATAL - " + errorText(fatalError));
    } finally {
        $.global.__CASCADE_TEST_MODE__ = undefined;
        $.global.__CASCADE_TEST_API__ = undefined;
        $.global.__CASCADE_TEST_FAIL__ = undefined;
        if (failed === 0 && testFolder) {
            try { testFolder.remove(); } catch (folderError) {}
        }
        if (originalActiveItem) {
            try { originalActiveItem.openInViewer(); } catch (viewerError) {}
        }
    }

    var reportFile = new File(Folder.temp.fullName + "/Cascade-SelfTest-" + sessionId + ".txt");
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
