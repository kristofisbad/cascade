//@target aftereffects

/*
 * Comprehensive Cascade v8 in-app self-test.
 *
 * Run from File > Scripts > Run Script File. Passing fixtures are removed.
 * Failed fixtures remain inside one clearly named project folder.
 */

(function cascadeSelfTest() {
    var TEST_NAME = "Cascade Self-Test v8";
    var FIXTURE_PREFIX = "__Cascade_SelfTest_";
    var EXPECTED_TESTS = 58;
    var sessionId = "cst_" + new Date().getTime();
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

    function assertNear(actual, expected, epsilon, message) {
        var tolerance = epsilon === undefined ? 0.05 : epsilon;
        var actualArray = actual !== null && actual !== undefined &&
            typeof actual.length === "number";
        var expectedArray = expected !== null && expected !== undefined &&
            typeof expected.length === "number";
        if (actualArray || expectedArray) {
            assertTrue(actualArray && expectedArray && actual.length >= expected.length,
                message + " (dimension mismatch)");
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
        currentFixture = testFolder.items.addComp(currentFixtureName, 960, 540, 1, 8, 25);
        currentFixture.workAreaStart = 0;
        currentFixture.workAreaDuration = 2;
        return currentFixture;
    }

    function test(name, callback) {
        testsRun++;
        var id = "C" + twoDigits(testsRun);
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

    function opacity(layer) {
        return transform(layer, "ADBE Opacity");
    }

    function addTarget(comp, name, positionValue) {
        var layer = comp.layers.addShape();
        layer.name = name;
        transform(layer, "ADBE Anchor Point").setValue([0, 0]);
        position(layer).setValue(positionValue || [100, 100]);
        scale(layer).setValue([100, 100]);
        rotation(layer).setValue(0);
        opacity(layer).setValue(100);
        return layer;
    }

    function addTargets(comp, count, prefix) {
        var layers = [];
        for (var i = 0; i < count; i++) {
            layers.push(addTarget(comp, prefix + " " + (i + 1), [100 + i * 100, 200]));
        }
        return layers;
    }

    function clearSelection(comp) {
        for (var i = 1; i <= comp.numLayers; i++) comp.layer(i).selected = false;
    }

    function selectLayers(comp, layers) {
        clearSelection(comp);
        for (var i = 0; i < layers.length; i++) layers[i].selected = true;
    }

    function effect(layer, name) {
        return api.findEffect(layer, name, null);
    }

    function effectsGroupCount(layer) {
        var effects = layer.property("ADBE Effect Parade");
        return effects ? effects.numProperties : 0;
    }

    function rigData(layer) {
        return api.parseRigLine(layer.comment);
    }

    function evaluated(property, time) {
        return property.valueAtTime(time, false);
    }

    function create(comp, layers, properties, loop, order) {
        selectLayers(comp, layers);
        return api.createRig(comp, layers, properties, loop, order);
    }

    function expressionFor(layer, propertyId) {
        var descriptor = api.targetDescriptor(layer, propertyId);
        return descriptor ? String(descriptor.property.expression || "") : "";
    }

    function keyTimeExists(property, time) {
        for (var i = 1; i <= property.numKeys; i++) {
            if (Math.abs(property.keyTime(i) - time) < 0.0001) return true;
        }
        return false;
    }

    function bakeRig(comp, instanceId) {
        var times = api.workAreaTimes(comp);
        var plans = api.bakePlansForRig(comp, instanceId, times);
        var members = api.findRigMembers(comp, instanceId);
        var keys = 0;
        api.withLayersUnlocked(members, function () {
            keys = api.bakePlans(plans);
            api.removeRig(comp, instanceId);
        });
        return { keys: keys, samples: times.length };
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

        test("Default Create makes one source-free Guide Shape controller", function () {
            var comp = makeFixture("Create_Default");
            var layers = addTargets(comp, 4, "Card");
            var projectItems = app.project.numItems;
            var rig = create(comp, layers, ["y"], true, "left");
            assertTrue(rig.controller.guideLayer, "Controls is not a Guide Layer.");
            assertTrue(rig.controller instanceof ShapeLayer, "Controls is not a Shape layer.");
            assertTrue(app.project.numItems === projectItems, "Create added a Project panel item.");
            assertTrue(rigData(rig.controller).role === "controller", "Controller metadata is missing.");
        });

        test("Progress receives two one-second keys at the playhead", function () {
            var comp = makeFixture("Progress_Keys");
            comp.time = 1.25;
            var expectedStart = comp.time;
            var rig = create(comp, addTargets(comp, 2, "Key"), ["y"], true, "left");
            var animation = effect(rig.controller, "Progress").property(1);
            assertTrue(animation.numKeys === 2, "Progress does not have two keys.");
            assertNear(animation.keyTime(1), expectedStart, 0.0001, "First key is not at the playhead.");
            assertNear(animation.keyTime(2), expectedStart + 1, 0.0001, "Progress is not one second long.");
            assertNear(animation.keyValue(1), 0, 0.001, "First Progress value is wrong.");
            assertNear(animation.keyValue(2), 100, 0.001, "Last Progress value is wrong.");
        });

        test("Delay uses a readable four-frame default", function () {
            var comp = makeFixture("Delay_Default");
            var rig = create(comp, addTargets(comp, 2, "Delay"), ["y"], true, "left");
            assertNear(effect(rig.controller, "Delay").property(1).value,
                4, 0.001, "Delay default is wrong.");
        });

        test("Create tags Y expressions and preserves comments", function () {
            var comp = makeFixture("Ownership_Comments");
            var layers = addTargets(comp, 2, "Owned");
            layers[0].comment = "User note";
            var rig = create(comp, layers, ["y"], true, "left");
            assertTrue(api.expressionOwnedBy(position(layers[0]).expression, rig.instanceId, "y"),
                "Y expression has the wrong owner.");
            assertTrue(layers[0].comment.indexOf("User note") >= 0, "User comment was removed.");
            assertTrue(position(layers[0]).expressionError === "", position(layers[0]).expressionError);
        });

        test("Loop Position leaves both cycle boundaries unchanged", function () {
            var comp = makeFixture("Loop_Boundaries");
            var layers = addTargets(comp, 2, "Loop");
            create(comp, layers, ["y"], true, "left");
            assertNear(evaluated(position(layers[0]), 0), [100, 200], 0.1,
                "Loop start moved the first layer.");
            assertTrue(Math.abs(evaluated(position(layers[0]), 0.5)[1] - 200) > 10,
                "Loop midpoint did not move the first layer.");
            assertNear(evaluated(position(layers[0]), 1), [100, 200], 0.1,
                "Loop restart produced a jump.");
        });

        test("Delay staggers later layers", function () {
            var comp = makeFixture("Delay_Stagger");
            var layers = addTargets(comp, 2, "Stagger");
            create(comp, layers, ["y"], true, "left");
            assertTrue(Math.abs(evaluated(position(layers[0]), 0.08)[1] - 200) > 0.5,
                "First layer did not start.");
            assertNear(evaluated(position(layers[1]), 0.08), [200, 200], 0.1,
                "Second layer started before its delay.");
            assertTrue(Math.abs(evaluated(position(layers[1]), 0.3)[1] - 200) > 0.5,
                "Second layer never started.");
        });

        test("Automatic looping overlaps the next sequence cleanly", function () {
            var comp = makeFixture("Loop_Overlap");
            var layers = addTargets(comp, 5, "Overlap");
            create(comp, layers, ["y"], true, "left");
            assertNear(evaluated(position(layers[0]), 1), [100, 200], 0.1,
                "First layer did not restart from rest.");
            assertTrue(Math.abs(evaluated(position(layers[4]), 1)[1] - 200) > 1,
                "Last layer stopped before the next sequence began.");
        });

        test("One-time Position starts displaced and settles once", function () {
            var comp = makeFixture("One_Time");
            var layers = addTargets(comp, 2, "Once");
            create(comp, layers, ["y"], false, "left");
            assertNear(evaluated(position(layers[0]), 0), [100, 150], 0.2,
                "One-time motion did not start displaced.");
            assertNear(evaluated(position(layers[0]), 1), [100, 200], 0.2,
                "One-time motion did not settle.");
            assertNear(evaluated(position(layers[0]), 4), [100, 200], 0.2,
                "One-time motion did not stay settled.");
            var yExpression = expressionFor(layers[0], "y");
            assertTrue(yExpression.indexOf("[base[0], base[1] - amount * motion]") >= 0 &&
                yExpression.indexOf("base[2]") === -1,
                "Combined Y expression emitted a third component.");
        });

        test("Update preserves custom Progress keys", function () {
            var comp = makeFixture("Custom_Progress");
            var layers = addTargets(comp, 2, "Custom");
            var rig = create(comp, layers, ["y"], true, "left");
            var animation = effect(rig.controller, "Progress").property(1);
            animation.setValueAtTime(0.4, 30);
            api.updateRig(comp, rig.instanceId, ["y"], false, "center");
            assertTrue(animation.numKeys === 3, "Update removed a custom Progress key.");
            assertNear(animation.valueAtTime(0.4, true), 30, 0.001,
                "Update changed a custom Progress value.");
        });

        test("Additional Progress keys affect the live result", function () {
            var comp = makeFixture("Extra_Progress_Key");
            var layers = addTargets(comp, 2, "Extra");
            var rig = create(comp, layers, ["y"], false, "left");
            var animation = effect(rig.controller, "Progress").property(1);
            var before = evaluated(position(layers[0]), 0.5)[1];
            animation.setValueAtTime(0.5, 10);
            var after = evaluated(position(layers[0]), 0.5)[1];
            assertTrue(Math.abs(after - before) > 5, "A custom Progress key had no effect.");
        });

        test("Y can be keyframed", function () {
            var comp = makeFixture("Position_Amount_Keys");
            var layers = addTargets(comp, 2, "Amount");
            var rig = create(comp, layers, ["y"], true, "left");
            var amount = effect(rig.controller, "Y").property(1);
            amount.setValueAtTime(0, 20);
            amount.setValueAtTime(0.5, 100);
            assertTrue(amount.numKeys === 2, "Y did not accept keys.");
            assertTrue(Math.abs(evaluated(position(layers[0]), 0.5)[1] - 200) > 80,
                "Keyframed Y did not affect motion.");
        });

        test("Scale adds proportional live motion", function () {
            var comp = makeFixture("Scale");
            var layers = addTargets(comp, 2, "Scale");
            create(comp, layers, ["scale"], true, "left");
            assertNear(evaluated(scale(layers[0]), 0), [100, 100], 0.1,
                "Scale changed at the loop boundary.");
            assertTrue(evaluated(scale(layers[0]), 0.5)[0] > 105,
                "Scale did not animate.");
            var scaleExpression = expressionFor(layers[0], "scale");
            assertTrue(scaleExpression.indexOf("[base[0] *") >= 0 &&
                scaleExpression.indexOf("base[2]") === -1,
                "Scale expression emitted a third component.");
        });

        test("Rotation adds live motion", function () {
            var comp = makeFixture("Rotation");
            var layers = addTargets(comp, 2, "Rotation");
            create(comp, layers, ["rotation"], true, "left");
            assertTrue(evaluated(rotation(layers[0]), 0.5) > 20,
                "Rotation did not animate.");
        });

        test("Opacity preserves its legal range", function () {
            var comp = makeFixture("Opacity");
            var layers = addTargets(comp, 2, "Opacity");
            create(comp, layers, ["opacity"], true, "left");
            var value = evaluated(opacity(layers[0]), 0.5);
            assertTrue(value >= 0 && value <= 100 && value < 75,
                "Opacity did not animate within its legal range.");
        });

        test("Multiple properties coexist without overwriting each other", function () {
            var comp = makeFixture("Multiple_Properties");
            var layers = addTargets(comp, 2, "Multi");
            var rig = create(comp, layers,
                ["y", "scale", "rotation", "opacity"], true, "left");
            var ids = api.currentRigPropertyIds(layers, rig.instanceId);
            assertTrue(ids.length === 4, "Not every requested property was installed.");
            assertTrue(position(layers[0]).expressionError === "" &&
                scale(layers[0]).expressionError === "" &&
                rotation(layers[0]).expressionError === "" &&
                opacity(layers[0]).expressionError === "", "A property expression failed.");
        });

        test("Controller has exact selected controls in fixed order", function () {
            var comp = makeFixture("Control_Order");
            var layers = addTargets(comp, 2, "Controls");
            var rig = create(comp, layers, ["opacity", "y", "rotation"], true, "left");
            var effects = rig.controller.property("ADBE Effect Parade");
            var expected = ["Progress", "Delay", "Y", "Rotation", "Opacity"];
            assertTrue(effects.numProperties === expected.length,
                "Controller has an unexpected control count.");
            for (var i = 0; i < expected.length; i++) {
                assertTrue(effects.property(i + 1).name === expected[i],
                    "Controller control order is wrong at " + (i + 1) + ".");
            }
            assertTrue(effect(rig.controller, "Scale") === null,
                "Controller created an unselected amount.");
        });

        test("Random ordering assigns one unique step per layer", function () {
            var comp = makeFixture("Order_Random");
            var layers = addTargets(comp, 10, "Random");
            create(comp, layers, ["y"], true, "random");
            var seen = {};
            for (var i = 0; i < layers.length; i++) seen[String(rigData(layers[i]).step)] = true;
            var count = 0;
            for (var key in seen) count++;
            assertTrue(count === 10, "Random order repeated or omitted a step.");
        });

        test("Update can add Rotation to one existing rig", function () {
            var comp = makeFixture("Update_Add_Rotation");
            var layers = addTargets(comp, 3, "Add");
            var rig = create(comp, layers, ["y"], true, "left");
            api.updateRig(comp, rig.instanceId, ["y", "rotation"], true, "left");
            assertTrue(api.expressionOwnedBy(rotation(layers[0]).expression,
                rig.instanceId, "rotation"), "Update did not add Rotation.");
            assertTrue(effect(rig.controller, "Rotation") !== null,
                "Update did not add the Rotation control.");
        });

        test("Update preserves animated amounts and native keys", function () {
            var comp = makeFixture("Update_Preserve_Animation");
            var layers = addTargets(comp, 2, "Preserve");
            rotation(layers[0]).setValueAtTime(-1, 12);
            var rig = create(comp, layers, ["y"], true, "left");
            var yAmount = effect(rig.controller, "Y").property(1);
            yAmount.setValueAtTime(0, 20);
            yAmount.setValueAtTime(1, 80);
            api.updateRig(comp, rig.instanceId, ["y", "scale", "rotation"], false, "right");
            yAmount = effect(rig.controller, "Y").property(1);
            assertTrue(yAmount.numKeys === 2 &&
                Math.abs(yAmount.valueAtTime(1, true) - 80) < 0.001,
                "Update changed retained Y animation.");
            assertTrue(keyTimeExists(rotation(layers[0]), -1),
                "Update removed a native Rotation key.");
            var effects = rig.controller.property("ADBE Effect Parade");
            var expected = ["Progress", "Delay", "Y", "Scale", "Rotation"];
            for (var i = 0; i < expected.length; i++) {
                assertTrue(effects.property(i + 1).name === expected[i],
                    "Update left controls out of fixed order.");
            }
        });

        test("Update can remove an owned property without changing its keys", function () {
            var comp = makeFixture("Update_Remove_Position");
            var layers = addTargets(comp, 2, "Remove Prop");
            position(layers[0]).setValueAtTime(-1, [50, 50]);
            var rig = create(comp, layers, ["y", "opacity"], true, "left");
            api.updateRig(comp, rig.instanceId, ["opacity"], true, "left");
            assertTrue(position(layers[0]).expression === "", "Position expression remained.");
            assertTrue(keyTimeExists(position(layers[0]), -1), "Underlying Position key was removed.");
            assertTrue(effect(rig.controller, "Y") === null,
                "Unused Position control remained.");
        });

        test("Changing Loop preserves Progress timing", function () {
            var comp = makeFixture("Update_Loop");
            var layers = addTargets(comp, 2, "Loop Update");
            var rig = create(comp, layers, ["y"], true, "left");
            var animation = effect(rig.controller, "Progress").property(1);
            animation.setValueAtTime(0.35, 18);
            api.updateRig(comp, rig.instanceId, ["y"], false, "left");
            assertTrue(animation.numKeys === 3, "Loop Update removed Progress keys.");
            assertTrue(rigData(rig.controller).loop === "0", "Loop metadata did not update.");
        });

        test("Renaming and reordering Controls keeps targets connected", function () {
            var comp = makeFixture("Controller_Rename");
            var layers = addTargets(comp, 2, "Rename");
            var rig = create(comp, layers, ["y"], true, "left");
            var before = evaluated(position(layers[0]), 0.5);
            rig.controller.name = "My Wave Controls";
            rig.controller.moveToEnd();
            var after = evaluated(position(layers[0]), 0.5);
            assertNear(after, before, 0.1, "Controller rename or reorder broke the link.");
        });

        test("Multiple rigs update independently", function () {
            var comp = makeFixture("Multiple_Rigs");
            var first = addTargets(comp, 2, "First");
            var second = addTargets(comp, 2, "Second");
            var rigA = create(comp, first, ["y"], true, "left");
            var rigB = create(comp, second, ["y"], true, "left");
            var secondExpression = expressionFor(second[0], "y");
            api.updateRig(comp, rigA.instanceId, ["y", "rotation"], false, "center");
            assertTrue(expressionFor(second[0], "y") === secondExpression,
                "Updating one rig changed another.");
            assertTrue(effect(rigB.controller, "Rotation") === null,
                "Updating one rig added controls to another.");
        });

        test("Mixed rig selections are rejected as ambiguous", function () {
            var comp = makeFixture("Mixed_Selection");
            var first = addTargets(comp, 2, "Mixed A");
            var second = addTargets(comp, 2, "Mixed B");
            create(comp, first, ["y"], true, "left");
            create(comp, second, ["y"], true, "left");
            selectLayers(comp, [first[0], second[0]]);
            assertTrue(api.selectionContext(comp).mode === "mixed",
                "Mixed rigs were treated as one rig.");
        });

        test("Create rejects fewer than two layers atomically", function () {
            var comp = makeFixture("Reject_Count");
            var layer = addTarget(comp, "Only One", [100, 100]);
            var before = comp.numLayers;
            var threw = false;
            try { api.createRig(comp, [layer], ["y"], true, "left"); } catch (error) { threw = true; }
            assertTrue(threw, "One layer was accepted.");
            assertTrue(comp.numLayers === before && position(layer).expression === "",
                "Rejected Create changed the composition.");
        });

        test("Create rejects an empty property selection atomically", function () {
            var comp = makeFixture("Reject_Properties");
            var layers = addTargets(comp, 2, "No Property");
            var before = comp.numLayers;
            var threw = false;
            try { api.createRig(comp, layers, [], true, "left"); } catch (error) { threw = true; }
            assertTrue(threw, "An empty property selection was accepted.");
            assertTrue(comp.numLayers === before && position(layers[0]).expression === "",
                "Rejected empty-property Create changed the composition.");
        });

        test("Create rejects an already-rigged target atomically", function () {
            var comp = makeFixture("Reject_Rigged");
            var layers = addTargets(comp, 2, "Rigged");
            var rig = create(comp, layers, ["y"], true, "left");
            var before = comp.numLayers;
            var expressionBefore = position(layers[0]).expression;
            var threw = false;
            try { api.createRig(comp, layers, ["y"], true, "right"); } catch (error) { threw = true; }
            var currentController = api.findController(comp, rig.instanceId);
            assertTrue(threw, "An already-rigged target was accepted.");
            assertTrue(comp.numLayers === before &&
                position(layers[0]).expression === expressionBefore &&
                currentController && currentController.index === rig.controller.index,
                "Rejected already-rigged Create changed the rig.");
        });

        test("Create never overwrites a user expression", function () {
            var comp = makeFixture("Reject_Expression");
            var layers = addTargets(comp, 2, "Conflict");
            position(layers[1]).expression = "value + [10, 0]";
            var before = comp.numLayers;
            var threw = false;
            try { api.createRig(comp, layers, ["y"], true, "left"); } catch (error) { threw = true; }
            assertTrue(threw, "A user expression was accepted.");
            assertTrue(position(layers[1]).expression === "value + [10, 0]",
                "User expression was changed.");
            assertTrue(comp.numLayers === before, "Conflict left a controller behind.");
        });

        test("Create rejects locked layers atomically", function () {
            var comp = makeFixture("Reject_Locked");
            var layers = addTargets(comp, 2, "Locked");
            layers[1].locked = true;
            var before = comp.numLayers;
            var threw = false;
            try { api.createRig(comp, layers, ["y"], true, "left"); } catch (error) { threw = true; }
            assertTrue(threw && layers[1].locked, "Locked layer was not safely refused.");
            assertTrue(comp.numLayers === before, "Locked rejection left a controller.");
        });

        test("Partial controller creation cleans up its helper", function () {
            var comp = makeFixture("Controller_Rollback");
            var before = comp.numLayers;
            var threw = false;
            try {
                api.createController(
                    comp,
                    "cascade_bad_controller",
                    ["missing"],
                    true,
                    "left"
                );
            } catch (error) {
                threw = true;
            }
            assertTrue(threw, "Invalid controller creation unexpectedly succeeded.");
            assertTrue(comp.numLayers === before,
                "Failed controller creation left a helper layer.");
        });

        test("Duplicate layer names remain distinct targets", function () {
            var comp = makeFixture("Duplicate_Names");
            var layers = addTargets(comp, 2, "Duplicate");
            layers[1].name = layers[0].name;
            var rig = create(comp, layers, ["y"], true, "left");
            assertTrue(api.findRigMembers(comp, rig.instanceId).length === 2,
                "Duplicate names collapsed into one target.");
            assertTrue(rigData(layers[0]).step !== rigData(layers[1]).step,
                "Duplicate names received the same identity.");
        });

        test("A deleted controller falls back to underlying values", function () {
            var comp = makeFixture("Deleted_Controller");
            var layers = addTargets(comp, 2, "Deleted");
            var rig = create(comp, layers, ["y"], true, "left");
            rig.controller.remove();
            assertTrue(position(layers[0]).expressionError === "", position(layers[0]).expressionError);
            assertNear(evaluated(position(layers[0]), 0.5), [100, 200], 0.1,
                "Deleted controller did not return the base value.");
        });

        test("A deleted link falls back and Update repairs it", function () {
            var comp = makeFixture("Deleted_Link");
            var layers = addTargets(comp, 2, "Link");
            var rig = create(comp, layers, ["y"], true, "left");
            var data = rigData(layers[0]);
            effect(layers[0], data.link).remove();
            assertNear(evaluated(position(layers[0]), 0.5), [100, 200], 0.1,
                "Missing link did not return the base value.");
            api.updateRig(comp, rig.instanceId, ["y"], true, "left");
            assertTrue(effect(layers[0], rigData(layers[0]).link) !== null,
                "Update did not repair the link.");
            assertTrue(Math.abs(evaluated(position(layers[0]), 0.5)[1] - 200) > 5,
                "Repaired link did not restore motion.");
        });

        test("Update refuses a changed Cascade Link atomically", function () {
            var comp = makeFixture("Changed_Link");
            var layers = addTargets(comp, 2, "Changed Link");
            var other = addTarget(comp, "Other Controller", [400, 300]);
            var rig = create(comp, layers, ["y"], true, "left");
            var data = rigData(layers[0]);
            var link = effect(layers[0], data.link).property(1);
            var expressionBefore = position(layers[0]).expression;
            var commentBefore = layers[0].comment;
            link.setValue(other.index);
            var threw = false;
            try {
                api.updateRig(comp, rig.instanceId, ["y"], false, "center");
            } catch (error) {
                threw = true;
            }
            assertTrue(threw, "Update overwrote a changed Layer Control.");
            assertTrue(link.value === other.index,
                "Rejected Update changed the Layer Control.");
            assertTrue(position(layers[0]).expression === expressionBefore &&
                layers[0].comment === commentBefore,
                "Rejected Update changed the live rig.");
        });

        test("Update refuses duplicate Cascade Links atomically", function () {
            var comp = makeFixture("Duplicate_Update_Link");
            var layers = addTargets(comp, 2, "Duplicate Update Link");
            var rig = create(comp, layers, ["y"], true, "left");
            var data = rigData(layers[0]);
            var effects = layers[0].property("ADBE Effect Parade");
            var duplicate = effects.addProperty("ADBE Layer Control");
            duplicate.name = data.link;
            duplicate.property(1).setValue(rig.controller.index);
            var expressionBefore = position(layers[0]).expression;
            var threw = false;
            try {
                api.updateRig(comp, rig.instanceId, ["y"], false, "left");
            } catch (error) {
                threw = true;
            }
            var matches = 0;
            for (var i = 1; i <= effects.numProperties; i++) {
                if (effects.property(i).name === data.link &&
                        effects.property(i).matchName ===
                            "ADBE Layer Control") {
                    matches++;
                }
            }
            assertTrue(threw, "Update guessed between duplicate Layer Controls.");
            assertTrue(matches === 2 &&
                position(layers[0]).expression === expressionBefore,
                "Rejected Update changed the duplicate-link rig.");
        });

        test("Remove restores comments, keys, and underlying values", function () {
            var comp = makeFixture("Remove");
            var layers = addTargets(comp, 2, "Remove");
            layers[0].comment = "Keep this comment";
            position(layers[0]).setValueAtTime(-1, [70, 80]);
            var rig = create(comp, layers, ["y", "opacity"], true, "left");
            var result = api.removeRig(comp, rig.instanceId);
            assertTrue(result.layers === 2, "Remove reported the wrong layer count.");
            assertTrue(position(layers[0]).expression === "" && opacity(layers[0]).expression === "",
                "Remove left owned expressions.");
            assertTrue(keyTimeExists(position(layers[0]), -1), "Remove deleted an underlying key.");
            assertTrue(layers[0].comment === "Keep this comment", "Remove changed the user comment.");
            assertTrue(api.findController(comp, rig.instanceId) === null, "Remove left Controls behind.");
            assertTrue(comp.selectedLayers.length === 2 && layers[0].selected && layers[1].selected,
                "Remove did not reselect the cleaned member layers.");
        });

        test("Remove preserves user content added to Controls", function () {
            var comp = makeFixture("Remove_Controls_User_Content");
            var layers = addTargets(comp, 2, "Preserve Controls");
            var rig = create(comp, layers, ["y"], true, "left");
            var userEffect = rig.controller.property("ADBE Effect Parade")
                .addProperty("ADBE Slider Control");
            userEffect.name = "User control";
            userEffect.property(1).setValue(19);
            var result = api.removeRig(comp, rig.instanceId);
            assertTrue(result.controlsKept === 1,
                "Remove did not report the retained Controls layer.");
            assertTrue(!api.parseRigLine(rig.controller.comment),
                "Retained Controls still has Cascade ownership metadata.");
            assertTrue(effect(rig.controller, "User control").property(1).value === 19,
                "User content on retained Controls changed.");
            assertTrue(position(layers[0]).expression === "",
                "Owned expressions remain after preserving Controls.");
        });

        test("Remove preserves animation added to a live control", function () {
            var comp = makeFixture("Remove_Animated_Control");
            var layers = addTargets(comp, 2, "Animated Control");
            var rig = create(comp, layers, ["y"], true, "left");
            var delay = effect(
                rig.controller,
                "Delay"
            ).property(1);
            delay.setValueAtTime(0, 3);
            delay.setValueAtTime(1, 8);
            var result = api.removeRig(comp, rig.instanceId);
            assertTrue(result.controlsKept === 1,
                "Remove did not retain Controls with user animation.");
            assertTrue(delay.numKeys === 2,
                "Remove deleted animation from a live control.");
            assertTrue(!api.parseRigLine(rig.controller.comment),
                "Retained Controls still has Cascade ownership metadata.");
        });

        test("Remove preserves a redirected Cascade Link", function () {
            var comp = makeFixture("Remove_Redirected_Link");
            var layers = addTargets(comp, 2, "Redirected Remove Link");
            var other = addTarget(comp, "Redirected Link Target", [400, 300]);
            var rig = create(comp, layers, ["y"], true, "left");
            var data = rigData(layers[0]);
            var link = effect(layers[0], data.link).property(1);
            link.setValue(other.index);
            var result = api.removeRig(comp, rig.instanceId);
            assertTrue(result.linksKept === 1,
                "Remove did not report the redirected Link.");
            var keptLink = effect(layers[0], data.link).property(1).value;
            var keptIndex = keptLink && keptLink.index ?
                keptLink.index : Number(keptLink);
            assertTrue(keptIndex === other.index,
                "Remove deleted or changed the redirected Link.");
            assertTrue(position(layers[0]).expression === "" &&
                !rigData(layers[0]),
                "Remove did not detach the layer from Cascade.");
        });

        test("Remove preserves links when Controls is missing", function () {
            var comp = makeFixture("Remove_Missing_Controls");
            var layers = addTargets(comp, 2, "Missing Controls");
            var rig = create(comp, layers, ["y"], true, "left");
            var firstLinkName = rigData(layers[0]).link;
            rig.controller.remove();
            var result = api.removeRig(comp, rig.instanceId);
            assertTrue(result.linksKept === 2,
                "Remove did not report the unverified Links.");
            assertTrue(effect(layers[0], firstLinkName) !== null,
                "Remove deleted a Link after its Controls layer was missing.");
            assertTrue(position(layers[0]).expression === "" &&
                !rigData(layers[0]),
                "Remove did not detach the damaged rig target.");
        });

        test("Remove never guesses between duplicate Cascade Links", function () {
            var comp = makeFixture("Remove_Duplicate_Link");
            var layers = addTargets(comp, 2, "Duplicate Link");
            var rig = create(comp, layers, ["y"], true, "left");
            var linkName = rigData(layers[0]).link;
            var effects = layers[0].property("ADBE Effect Parade");
            var duplicate = effects.addProperty("ADBE Layer Control");
            duplicate.name = linkName;
            duplicate.property(1).setValue(rig.controller.index);
            var result = api.removeRig(comp, rig.instanceId);
            var matches = 0;
            for (var i = 1; i <= effects.numProperties; i++) {
                if (effects.property(i).name === linkName &&
                        effects.property(i).matchName ===
                            "ADBE Layer Control") {
                    matches++;
                }
            }
            assertTrue(result.linksKept === 1 && matches === 2,
                "Remove guessed between duplicate Cascade Links.");
        });

        test("Remove detaches duplicate Controls layers safely", function () {
            var comp = makeFixture("Remove_Duplicate_Controls");
            var layers = addTargets(comp, 2, "Duplicate Controls");
            var rig = create(comp, layers, ["y"], true, "left");
            var duplicate = rig.controller.duplicate();
            var result = api.removeRig(comp, rig.instanceId);
            assertTrue(result.controlsKept === 2 &&
                result.linksKept === 2,
                "Remove guessed between duplicate Controls layers.");
            assertTrue(!api.parseRigLine(rig.controller.comment) &&
                !api.parseRigLine(duplicate.comment),
                "A duplicate Controls layer kept Cascade ownership.");
            assertTrue(position(layers[0]).expression === "",
                "Owned animation remained after duplicate-guide cleanup.");
        });

        test("Update rejects duplicate managed controls atomically", function () {
            var comp = makeFixture("Update_Duplicate_Control");
            var layers = addTargets(comp, 2, "Duplicate Control");
            var rig = create(comp, layers, ["y"], true, "left");
            var expressionBefore = position(layers[0]).expression;
            var effects = rig.controller.property("ADBE Effect Parade");
            var duplicate = effects.addProperty("ADBE Slider Control");
            duplicate.name = "Delay";
            duplicate.property(1).setValue(99);
            var threw = false;
            try {
                api.updateRig(
                    comp,
                    rig.instanceId,
                    ["y", "rotation"],
                    false,
                    "left"
                );
            } catch (error) {
                threw = true;
            }
            assertTrue(threw, "Update accepted duplicate managed controls.");
            assertTrue(position(layers[0]).expression === expressionBefore &&
                rotation(layers[0]).expression === "",
                "Rejected duplicate-control Update changed the rig.");
        });

        test("Repeated Remove is harmless", function () {
            var comp = makeFixture("Repeated_Remove");
            var layers = addTargets(comp, 2, "Repeat");
            var rig = create(comp, layers, ["y"], true, "left");
            api.removeRig(comp, rig.instanceId);
            var second = api.removeRig(comp, rig.instanceId);
            assertTrue(second.layers === 0 && second.expressions === 0,
                "Repeated Remove touched unrelated state.");
        });

        test("Animated Bake creates reduced keys and removes the rig", function () {
            var comp = makeFixture("Bake_Animated");
            comp.workAreaStart = 0;
            comp.workAreaDuration = 1;
            var layers = addTargets(comp, 2, "Bake");
            var rig = create(comp, layers, ["y"], false, "left");
            var result = bakeRig(comp, rig.instanceId);
            assertTrue(result.keys > 0, "Bake did not create keys.");
            assertTrue(result.keys < result.samples * layers.length,
                "Bake wrote every sampled frame without reduction.");
            assertTrue(position(layers[0]).expression === "", "Bake left an expression.");
            assertTrue(api.findController(comp, rig.instanceId) === null, "Bake left Controls.");
        });

        test("Static Bake writes no redundant key run", function () {
            var comp = makeFixture("Bake_Static");
            comp.workAreaStart = 3;
            comp.workAreaDuration = 1;
            var layers = addTargets(comp, 2, "Static");
            var rig = create(comp, layers, ["y"], false, "left");
            var result = bakeRig(comp, rig.instanceId);
            assertTrue(result.keys === 0, "Static Bake created redundant keys.");
            assertTrue(position(layers[0]).numKeys === 0, "Static property contains keys.");
        });

        test("Bake refuses original keys inside the work area", function () {
            var comp = makeFixture("Bake_Conflict");
            comp.workAreaStart = 0;
            comp.workAreaDuration = 1;
            var layers = addTargets(comp, 2, "Bake Conflict");
            position(layers[0]).setValueAtTime(0.5, [120, 220]);
            var rig = create(comp, layers, ["y"], false, "left");
            var threw = false;
            try { api.bakePlansForRig(comp, rig.instanceId, api.workAreaTimes(comp)); }
            catch (error) { threw = true; }
            assertTrue(threw, "Bake accepted an original key in the work area.");
            assertTrue(api.findController(comp, rig.instanceId) !== null,
                "Rejected Bake damaged the live rig.");
            assertTrue(keyTimeExists(position(layers[0]), 0.5), "Rejected Bake removed the user key.");
        });

        test("Bake refuses an incomplete link without changes", function () {
            var comp = makeFixture("Bake_Incomplete_Link");
            comp.workAreaStart = 0;
            comp.workAreaDuration = 1;
            var layers = addTargets(comp, 2, "Bake Incomplete");
            var rig = create(comp, layers, ["y"], false, "left");
            var expressionBefore = position(layers[0]).expression;
            effect(layers[0], rigData(layers[0]).link).remove();
            var threw = false;
            try { api.bakePlansForRig(comp, rig.instanceId, api.workAreaTimes(comp)); }
            catch (error) { threw = true; }
            var currentController = api.findController(comp, rig.instanceId);
            assertTrue(threw, "Bake accepted an incomplete member link.");
            assertTrue(position(layers[0]).expression === expressionBefore &&
                currentController && currentController.index === rig.controller.index &&
                position(layers[0]).numKeys === 0,
                "Rejected incomplete Bake changed the live rig.");
        });

        test("Bake preserves adjacent keys outside the work area", function () {
            var comp = makeFixture("Bake_Adjacent");
            comp.workAreaStart = 0;
            comp.workAreaDuration = 1;
            var layers = addTargets(comp, 2, "Adjacent");
            position(layers[0]).setValueAtTime(-1, [50, 150]);
            position(layers[0]).setValueAtTime(2, [150, 250]);
            var rig = create(comp, layers, ["y"], false, "left");
            bakeRig(comp, rig.instanceId);
            assertTrue(keyTimeExists(position(layers[0]), -1), "Bake removed the earlier user key.");
            assertTrue(keyTimeExists(position(layers[0]), 2), "Bake removed the later user key.");
        });

        test("Locked Bake restores the layer lock", function () {
            var comp = makeFixture("Bake_Locked");
            comp.workAreaStart = 0;
            comp.workAreaDuration = 1;
            var layers = addTargets(comp, 2, "Locked Bake");
            var rig = create(comp, layers, ["y"], false, "left");
            layers[0].locked = true;
            var times = api.workAreaTimes(comp);
            var plans = api.bakePlansForRig(comp, rig.instanceId, times);
            var members = api.findRigMembers(comp, rig.instanceId);
            api.withLayersUnlocked(members, function () {
                api.bakePlans(plans);
                api.removeRig(comp, rig.instanceId);
            });
            assertTrue(layers[0].locked, "Bake did not restore the target lock.");
        });

        test("Create rejects mixed 3D targets atomically", function () {
            var comp = makeFixture("Reject_3D_Create");
            var layers = addTargets(comp, 2, "Three D Create");
            layers[1].threeDLayer = true;
            var before = comp.numLayers;
            var firstComment = layers[0].comment;
            var threw = false;
            try { create(comp, layers, ["y"], true, "left"); } catch (error) { threw = true; }
            assertTrue(threw, "A mixed 3D Create selection was accepted.");
            assertTrue(comp.numLayers === before &&
                position(layers[0]).expression === "" &&
                layers[0].comment === firstComment &&
                effectsGroupCount(layers[0]) === 0,
                "Rejected 3D Create changed a 2D target.");
        });

        test("Separated Position controls only Y", function () {
            var comp = makeFixture("Position_Separated");
            var layers = addTargets(comp, 2, "Separated");
            for (var i = 0; i < layers.length; i++) position(layers[i]).dimensionsSeparated = true;
            var rig = create(comp, layers, ["y"], true, "left");
            var leader = position(layers[0]);
            var x = leader.getSeparationFollower(0);
            var y = leader.getSeparationFollower(1);
            assertTrue(x.expression === "", "Separated X received an expression.");
            assertTrue(api.expressionOwnedBy(y.expression, rig.instanceId, "y"),
                "Separated Y did not receive the owned expression.");
            assertTrue(y.expressionError === "", y.expressionError);
        });

        test("Parented targets preserve local transform dimensions", function () {
            var comp = makeFixture("Parented");
            var parent = addTarget(comp, "Parent", [400, 250]);
            rotation(parent).setValue(25);
            scale(parent).setValue([150, 70]);
            var layers = addTargets(comp, 2, "Child");
            for (var i = 0; i < layers.length; i++) {
                layers[i].parent = parent;
                rotation(layers[i]).setValue(0);
                scale(layers[i]).setValue([100, 100]);
            }
            create(comp, layers, ["y"], true, "left");
            var value = evaluated(position(layers[0]), 0.5);
            assertTrue(position(layers[0]).expressionError === "",
                position(layers[0]).expressionError);
            assertTrue(value && value.length >= 2,
                "Parented Position returned fewer than two components.");
            assertTrue(isFinite(value[0]) && isFinite(value[1]),
                "Parented Position returned a non-finite X or Y value.");
        });

        test("A missing Progress control falls back without errors", function () {
            var comp = makeFixture("Missing_Progress");
            var layers = addTargets(comp, 2, "Missing Progress");
            var rig = create(comp, layers, ["y"], true, "left");
            effect(rig.controller, "Progress").remove();
            assertTrue(position(layers[0]).expressionError === "", position(layers[0]).expressionError);
            assertNear(evaluated(position(layers[0]), 0.5), [100, 200], 0.1,
                "Missing Progress did not return the base value.");
        });

        test("Equal Progress endpoints fall back safely", function () {
            var comp = makeFixture("Equal_Progress");
            var layers = addTargets(comp, 2, "Equal Progress");
            var rig = create(comp, layers, ["y"], true, "left");
            var animation = effect(rig.controller, "Progress").property(1);
            animation.setValueAtKey(2, 0);
            assertTrue(position(layers[0]).expressionError === "", position(layers[0]).expressionError);
            assertNear(evaluated(position(layers[0]), 0.5), [100, 200], 0.1,
                "Equal Progress endpoints returned an invalid result.");
        });

        test("Unsafe work-area sample counts are refused", function () {
            makeFixture("Bake_Limit");
            var threw = false;
            try {
                api.workAreaTimes({
                    workAreaStart: 0,
                    workAreaDuration: 1000,
                    frameDuration: 1 / 25
                });
            } catch (error) {
                threw = errorText(error).indexOf("too long") !== -1;
            }
            assertTrue(threw, "An unsafe Bake sample count was accepted.");
        });

        test("Update rejects a converted 3D member atomically", function () {
            var comp = makeFixture("Reject_3D_Update");
            var layers = addTargets(comp, 2, "Three D Update");
            var rig = create(comp, layers, ["y"], true, "left");
            var expressionBefore = position(layers[0]).expression;
            var commentBefore = layers[0].comment;
            var effectCountBefore = rig.controller.property("ADBE Effect Parade").numProperties;
            layers[1].threeDLayer = true;
            var threw = false;
            try {
                api.updateRig(comp, rig.instanceId, ["y", "rotation"], false, "center");
            } catch (error) {
                threw = true;
            }
            assertTrue(threw, "Update accepted a converted 3D member.");
            assertTrue(position(layers[0]).expression === expressionBefore &&
                layers[0].comment === commentBefore &&
                rig.controller.property("ADBE Effect Parade").numProperties === effectCountBefore &&
                effect(rig.controller, "Rotation") === null,
                "Rejected 3D Update changed the rig.");
        });

        test("Old Cascade expressions are protected", function () {
            var comp = makeFixture("Old_Expression");
            var layers = addTargets(comp, 2, "Old Cascade");
            var oldExpression = "// Cascade:v7:old:y\nvalue + [0, 10];";
            position(layers[1]).expression = oldExpression;
            var before = comp.numLayers;
            var threw = false;
            try { create(comp, layers, ["y"], true, "left"); } catch (error) { threw = true; }
            assertTrue(threw, "Create adopted an old Cascade expression.");
            assertTrue(position(layers[1]).expression === oldExpression &&
                comp.numLayers === before,
                "Create overwrote or adopted an old Cascade expression.");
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
        Folder.temp.fullName + "/Cascade-SelfTest-" + sessionId + ".txt"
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
