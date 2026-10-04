var assert = require("assert");
var fs = require("fs");
var path = require("path");

var cascadePath = path.resolve(__dirname, "..", "Cascade.jsx");
var source = fs.readFileSync(cascadePath, "utf8");
var focusedOrderTestPath = path.resolve(__dirname, "Cascade-Order-SelfTest.jsx");
var focusedOrderTest = fs.readFileSync(focusedOrderTestPath, "utf8");
var comprehensiveTestPath = path.resolve(__dirname, "Cascade-SelfTest.jsx");
var comprehensiveTest = fs.readFileSync(comprehensiveTestPath, "utf8");
var start = source.indexOf("var PANEL_NAME");
var end = source.indexOf("// ========== COMPACT SCRIPTUI");

assert(start >= 0, "Could not find the Cascade constants section.");
assert(end > start, "Could not find the end of the testable Cascade section.");

var api = new Function(
    source.slice(start, end) +
    "\nreturn {" +
    "buildExpression: buildExpression," +
    "expressionIsOurs: expressionIsOurs," +
    "expressionInstanceId: expressionInstanceId," +
    "expressionKind: expressionKind," +
    "expressionOwnedBy: expressionOwnedBy," +
    "buildRigLine: buildRigLine," +
    "parseRigLine: parseRigLine," +
    "stripRigLine: stripRigLine," +
    "sortPointEntries: sortPointEntries," +
    "stepIndexes: stepIndexes," +
    "reducedSampleIndexes: reducedSampleIndexes" +
    "};"
)();

assert.strictEqual(api.expressionIsOurs({ expression: "// Cascade:v8:rig_1:y\nvalue;" }), true);
assert.strictEqual(api.expressionIsOurs({ expression: "// Cascade:v7:rig_1:position\nvalue;" }), false);
assert.strictEqual(api.expressionIsOurs({ expression: "// Cascade:v5\nvalue;" }), false);
assert.strictEqual(api.expressionIsOurs({ expression: "// StaggeredWaveAnimator:v4\nvalue;" }), false);
assert.strictEqual(api.expressionIsOurs({ expression: "value + 10;" }), false);
assert.strictEqual(api.expressionInstanceId("// Cascade:v8:rig_1:y\nvalue;"), "rig_1");
assert.strictEqual(api.expressionKind("// Cascade:v8:rig_1:y\nvalue;"), "y");
assert.strictEqual(api.expressionOwnedBy("// Cascade:v8:rig_1:y\nvalue;", "rig_1", "y"), true);
assert.strictEqual(api.expressionOwnedBy("// Cascade:v8:rig_10:y\nvalue;", "rig_1", "y"), false);

var metadata = {
    id: "rig_1",
    role: "target",
    loop: true,
    order: "center",
    step: 2,
    maxStep: 4,
    linkName: "Cascade Link 2",
    props: ["y", "opacity"]
};
var rigLine = api.buildRigLine(metadata);
var parsed = api.parseRigLine("User comment\n" + rigLine);
assert.strictEqual(rigLine.indexOf("CascadeRig:v8;"), 0);
assert.strictEqual(parsed.id, "rig_1");
assert.strictEqual(parsed.role, "target");
assert.strictEqual(parsed.order, "center");
assert.strictEqual(parsed.link, "Cascade Link 2");
assert.strictEqual(parsed.props, "y,opacity");
assert.strictEqual(api.stripRigLine("User comment\n" + rigLine), "User comment");
assert.strictEqual(api.parseRigLine("CascadeRig:v7;id=old;role=target;"), null);

var orderIds = ["left", "right", "center", "edges", "random"];
for (var orderIdIndex = 0; orderIdIndex < orderIds.length; orderIdIndex++) {
    var steps = api.stepIndexes(20, orderIds[orderIdIndex]).slice().sort(function (a, b) {
        return a - b;
    });
    for (var stepIndex = 0; stepIndex < steps.length; stepIndex++) {
        assert.strictEqual(steps[stepIndex], stepIndex);
    }
}

var pointEntries = [
    { layer: { index: 5, name: "topLeft" }, x: 50, y: 50 },
    { layer: { index: 4, name: "center" }, x: 300, y: 300 },
    { layer: { index: 3, name: "topRight" }, x: 550, y: 50 },
    { layer: { index: 2, name: "bottomRight" }, x: 550, y: 550 },
    { layer: { index: 1, name: "bottomLeft" }, x: 50, y: 550 }
];
function pointNames(entries) {
    var names = [];
    for (var pointIndex = 0; pointIndex < entries.length; pointIndex++) {
        names.push(entries[pointIndex].layer.name);
    }
    return names;
}
assert.deepStrictEqual(pointNames(api.sortPointEntries(pointEntries, "left")),
    ["topLeft", "bottomLeft", "center", "topRight", "bottomRight"]);
assert.deepStrictEqual(pointNames(api.sortPointEntries(pointEntries, "right")),
    ["topRight", "bottomRight", "center", "topLeft", "bottomLeft"]);
assert.deepStrictEqual(pointNames(api.sortPointEntries(pointEntries, "center")),
    ["center", "topLeft", "bottomLeft", "topRight", "bottomRight"]);
assert.deepStrictEqual(pointNames(api.sortPointEntries(pointEntries, "edges")),
    ["topLeft", "bottomLeft", "topRight", "bottomRight", "center"]);

var kinds = [
    { id: "y", output: "yScalar", amount: "Y" },
    { id: "y", output: "yVector", amount: "Y" },
    { id: "scale", output: "scale", amount: "Scale" },
    { id: "rotation", output: "rotation", amount: "Rotation" },
    { id: "opacity", output: "opacity", amount: "Opacity" }
];
var expressionCount = 0;
for (var loopIndex = 0; loopIndex < 2; loopIndex++) {
    for (var kindIndex = 0; kindIndex < kinds.length; kindIndex++) {
        var expression = api.buildExpression({
            instanceId: "rig_1",
            kind: kinds[kindIndex].id,
            outputKind: kinds[kindIndex].output,
            linkName: "Cascade Link",
            amountName: kinds[kindIndex].amount,
            step: 3,
            maxStep: 7,
            loop: loopIndex === 1
        });
        assert.strictEqual(expression.indexOf("// Cascade:v8:rig_1:" + kinds[kindIndex].id), 0);
        assert.strictEqual(/NaN|undefined/.test(expression), false);
        assert(expression.indexOf('effect("Progress")') >= 0);
        assert(expression.indexOf('effect("Delay")') >= 0);
        assert(expression.indexOf("Math.max(duration, (7 + 1) * delay)") >= 0);
        assert(expression.indexOf("time < firstTime + 3 * delay") >= 0);
        if (loopIndex === 1) assert(expression.indexOf("Math.sin(progress * Math.PI)") >= 0);
        else assert(expression.indexOf("var motion = 1 - progress") >= 0);
        if (kinds[kindIndex].output === "yVector") {
            assert(expression.indexOf("[base[0], base[1] - amount * motion]") >= 0);
            assert(expression.indexOf("base.length") === -1);
        }
        if (kinds[kindIndex].output === "scale") {
            assert(expression.indexOf("[base[0] *") >= 0);
            assert(expression.indexOf("base[2]") === -1);
        }
        new Function("value", "time", "effect", "thisComp", expression);
        expressionCount++;
    }
}

assert.deepStrictEqual(api.reducedSampleIndexes([0, 1, 2], [5, 5, 5], 0.01), [0]);
assert.deepStrictEqual(api.reducedSampleIndexes([0, 1, 2], [0, 5, 10], 0.01), [0, 2]);
assert.deepStrictEqual(api.reducedSampleIndexes([0, 1, 2], [0, 10, 0], 0.01), [0, 1, 2]);
assert.deepStrictEqual(
    api.reducedSampleIndexes([0, 1, 2], [[0, 0], [5, 5], [10, 10]], 0.01),
    [0, 2]
);

assert(source.indexOf('id: "y"') >= 0);
assert(source.indexOf('label: "Y"') >= 0);
assert(source.indexOf('var ANIMATION_NAME = "Progress"') >= 0);
assert(source.indexOf('var DELAY_NAME = "Delay"') >= 0);
assert(source.indexOf('{ id: "left", label: "Left \\u2192 Right" }') >= 0);
assert(source.indexOf('{ id: "right", label: "Right \\u2192 Left" }') >= 0);
assert(source.indexOf('{ id: "center", label: "Center \\u2192 Out" }') >= 0);
assert(source.indexOf('{ id: "edges", label: "Edges \\u2192 In" }') >= 0);
assert(source.indexOf('{ id: "random", label: "Random" }') >= 0);
assert(source.indexOf('"dropdownlist"') >= 0);
assert(source.indexOf("orderDropdown.preferredSize.width = 150") >= 0);
assert(source.indexOf("orderDropdown.maximumSize.width = 150") >= 0);
assert(source.indexOf("previousOrderButton") === -1);
assert(source.indexOf("nextOrderButton") === -1);
assert(source.indexOf("Layer order") === -1);
assert(source.indexOf("StaggeredWaveAnimator") === -1);
assert(source.indexOf("LEGACY_EXPRESSION_PREFIX") === -1);
assert(source.indexOf("selectedLegacyLayers") === -1);
assert(source.indexOf("legacyBakePlans") === -1);
assert(source.indexOf("removeLegacy") === -1);
assert(source.indexOf('undefined, "Animate"') === -1);
assert(source.indexOf('undefined, "Position"') === -1);
assert(source.indexOf('undefined, "Loop continuously"') === -1);
assert(source.indexOf('undefined, "Animate layers"') === -1);
assert(source.indexOf('undefined, "Update animation"') === -1);
assert(source.indexOf('undefined, "Keep result"') === -1);
assert(source.indexOf('undefined, "Create"') >= 0);
assert(source.indexOf('actionButton.text = "Update"') >= 0);
assert(source.indexOf('undefined, "Bake"') >= 0);
assert(source.indexOf('undefined, "Remove"') >= 0);
assert(source.indexOf('undefined, "Loop"') >= 0);
assert(source.indexOf("comp.layers.addShape()") >= 0);
assert(source.indexOf("ADBE Layer Control") >= 0);
assert(source.indexOf("app.endUndoGroup();") >= 0);
assert(source.indexOf("selectLayers(comp, members)") >= 0);
assert(source.indexOf("sourcePointToComp(localPoint)") >= 0);
assert(source.indexOf("pointDistanceSquared(first, center)") >= 0);
assert(source.indexOf("app.scheduleTask") === -1);
assert(source.indexOf("mouseover") === -1);
assert(source.indexOf("mousemove") === -1);
assert(source.indexOf('if (layers[i].threeDLayer) throw new Error("3D is unsupported.")') >= 0);
assert(source.indexOf('if (members[i].threeDLayer) throw new Error("3D is unsupported.")') >= 0);
assert(source.indexOf("Bake the work area and remove the live rig?") >= 0);
assert.strictEqual((source.match(/confirm\(/g) || []).length, 1);
assert(source.indexOf("finishRow.visible = false") >= 0);
assert(source.indexOf("finishRow.visible = true") >= 0);
assert(source.indexOf("win.minimumSize = [190, 220]") >= 0);
assert(source.indexOf("function findUniqueEffect(") >= 0);
assert(source.indexOf("function findControllers(") >= 0);
assert(source.indexOf("function validateUpdateControlIdentity(") >= 0);
assert(source.indexOf("function controllerHasUserContent") >= 0);
assert(source.indexOf("function generatedEffectHasUserAnimation") >= 0);

assert(focusedOrderTest.indexOf("var EXPECTED_TESTS = 9") >= 0);
assert(focusedOrderTest.indexOf('create(comp, layers, "left")') >= 0);
assert(focusedOrderTest.indexOf("Random remains unchanged on Update") >= 0);
assert(focusedOrderTest.indexOf("visible bounds centers instead of anchor positions") >= 0);
assert(comprehensiveTest.indexOf("var EXPECTED_TESTS = 58") >= 0);
assert(comprehensiveTest.indexOf("Update preserves animated amounts and native keys") >= 0);
assert(comprehensiveTest.indexOf("Bake refuses an incomplete link without changes") >= 0);
assert(comprehensiveTest.indexOf("Create rejects mixed 3D targets atomically") >= 0);
assert(comprehensiveTest.indexOf("Update rejects a converted 3D member atomically") >= 0);
assert(comprehensiveTest.indexOf("Old Cascade expressions are protected") >= 0);
assert(comprehensiveTest.indexOf("Controller has exact selected controls in fixed order") >= 0);
assert(comprehensiveTest.indexOf("Partial controller creation cleans up its helper") >= 0);
assert(comprehensiveTest.indexOf("Update refuses a changed Cascade Link atomically") >= 0);
assert(comprehensiveTest.indexOf("Update refuses duplicate Cascade Links atomically") >= 0);
assert(comprehensiveTest.indexOf("Remove preserves user content added to Controls") >= 0);
assert(comprehensiveTest.indexOf("Remove preserves a redirected Cascade Link") >= 0);

// A disabled ScriptUI button swallows the click before the mousedown refresh
// can enable it, so panel buttons must never be disabled, and a relabeled
// action must not run the other operation.
assert(!/(actionButton|bakeButton|removeButton)\.enabled\s*=/.test(source),
    "Panel buttons must never be disabled");
assert(source.indexOf("labelAtMousedown = actionButton.text;") >= 0 &&
    source.indexOf("clickedLabel !== actionLabel(context)") >= 0,
    "A click on a relabeled Create/Update must not run the other action");

console.log("Cascade smoke checks passed: " + expressionCount + " generated expressions and v8 helpers.");
