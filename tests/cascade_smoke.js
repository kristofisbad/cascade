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
    "wrapIndex: wrapIndex," +
    "sortPointEntries: sortPointEntries," +
    "stepIndexes: stepIndexes," +
    "reducedSampleIndexes: reducedSampleIndexes" +
    "};"
)();

assert.strictEqual(api.expressionIsOurs({ expression: "// Cascade:v7:rig_1:position\nvalue;" }), true);
assert.strictEqual(api.expressionIsOurs({ expression: "// Cascade:v5\nvalue;" }), true);
assert.strictEqual(api.expressionIsOurs({ expression: "// StaggeredWaveAnimator:v4\nvalue;" }), true);
assert.strictEqual(api.expressionIsOurs({ expression: "value + 10;" }), false);
assert.strictEqual(api.expressionInstanceId("// Cascade:v7:rig_1:position\nvalue;"), "rig_1");
assert.strictEqual(api.expressionKind("// Cascade:v7:rig_1:position\nvalue;"), "position");
assert.strictEqual(api.expressionOwnedBy("// Cascade:v7:rig_1:position\nvalue;", "rig_1", "position"), true);
assert.strictEqual(api.expressionOwnedBy("// Cascade:v7:rig_10:position\nvalue;", "rig_1", "position"), false);

var metadata = {
    id: "rig_1",
    role: "target",
    loop: true,
    order: 3,
    step: 2,
    maxStep: 4,
    linkName: "Cascade Link 2",
    props: ["position", "opacity"]
};
var rigLine = api.buildRigLine(metadata);
var parsed = api.parseRigLine("User comment\n" + rigLine);
assert.strictEqual(parsed.id, "rig_1");
assert.strictEqual(parsed.role, "target");
assert.strictEqual(parsed.link, "Cascade Link 2");
assert.strictEqual(parsed.props, "position,opacity");
assert.strictEqual(api.stripRigLine("User comment\n" + rigLine), "User comment");
assert.strictEqual(api.wrapIndex(-1, 6), 5);
assert.strictEqual(api.wrapIndex(6, 6), 0);
assert.strictEqual(api.wrapIndex(3, 6), 3);

assert.deepStrictEqual(api.stepIndexes(5, 0), [0, 1, 2, 3, 4]);
assert.deepStrictEqual(api.stepIndexes(5, 3), [0, 1, 2, 3, 4]);
assert.deepStrictEqual(api.stepIndexes(5, 4), [0, 1, 2, 3, 4]);
var randomSteps = api.stepIndexes(20, 5).slice().sort(function (a, b) { return a - b; });
for (var randomIndex = 0; randomIndex < randomSteps.length; randomIndex++) {
    assert.strictEqual(randomSteps[randomIndex], randomIndex);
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
assert.deepStrictEqual(pointNames(api.sortPointEntries(pointEntries, 0)),
    ["topLeft", "bottomLeft", "center", "topRight", "bottomRight"]);
assert.deepStrictEqual(pointNames(api.sortPointEntries(pointEntries, 1)),
    ["topRight", "bottomRight", "center", "topLeft", "bottomLeft"]);
assert.deepStrictEqual(pointNames(api.sortPointEntries(pointEntries, 3)),
    ["center", "topLeft", "bottomLeft", "topRight", "bottomRight"]);
assert.deepStrictEqual(pointNames(api.sortPointEntries(pointEntries, 4)),
    ["topLeft", "bottomLeft", "topRight", "bottomRight", "center"]);

var kinds = [
    { id: "position", output: "positionScalar", amount: "Position distance" },
    { id: "position", output: "positionVector", amount: "Position distance" },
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
        assert.strictEqual(expression.indexOf("// Cascade:v7:rig_1:" + kinds[kindIndex].id), 0);
        assert.strictEqual(/NaN|undefined/.test(expression), false);
        assert(expression.indexOf("Delay between layers") >= 0);
        assert(expression.indexOf("Math.max(duration, (7 + 1) * delay)") >= 0);
        assert(expression.indexOf("time < firstTime + 3 * delay") >= 0);
        if (loopIndex === 1) assert(expression.indexOf("Math.sin(progress * Math.PI)") >= 0);
        else assert(expression.indexOf("var motion = 1 - progress") >= 0);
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

assert(source.indexOf("Show Advanced Options") === -1);
assert(source.indexOf("Preview") === -1);
assert(source.indexOf("Reset Defaults") === -1);
assert(source.indexOf("Scale Y") === -1);
assert(source.indexOf("Time Stagger Using Markers") === -1);
assert(source.indexOf("Loop Overlap") === -1);
assert(source.indexOf("Loop continuously") >= 0);
assert(source.indexOf("Create / Update animation") === -1);
assert(source.indexOf("Create animation") === -1);
assert(source.indexOf("Animate layers") >= 0);
assert(source.indexOf("Update animation") >= 0);
assert(source.indexOf("Keep result") >= 0);
assert(source.indexOf("comp.layers.addShape()") >= 0);
assert(source.indexOf("ADBE Layer Control") >= 0);
assert(source.indexOf("app.endUndoGroup();") >= 0);
assert(source.indexOf("selectLayers(comp, members)") >= 0);
assert(source.indexOf("refreshUI(true);\n                setStatus(successShort, successDetail);") >= 0);
assert(source.indexOf("sourcePointToComp(localPoint)") >= 0);
assert(source.indexOf("pointDistanceSquared(first, center)") >= 0);
assert(source.indexOf("radiobutton") === -1);
assert(source.indexOf("var selectedOrderIndex = 0") >= 0);
assert(source.indexOf("previousOrderButton") >= 0);
assert(source.indexOf("nextOrderButton") >= 0);
assert(source.indexOf("function updateResponsiveLayout") === -1);
assert(source.indexOf("win.minimumSize = [180, 300]") >= 0);
assert(source.indexOf("animated or expression-controlled Cascade Link") >= 0);
assert(source.indexOf("if (controller) controller.remove()") >= 0);
var animateUi = source.indexOf("var animateLabel");
var orderUi = source.indexOf("var orderLabel", animateUi);
var loopUi = source.indexOf("var loopCheck", orderUi);
var actionUi = source.indexOf("var actionButton", orderUi);
assert(animateUi >= 0 && animateUi < orderUi && orderUi < actionUi && actionUi < loopUi);
assert(focusedOrderTest.indexOf("var EXPECTED_TESTS = 8") >= 0);
assert(focusedOrderTest.indexOf("sourcePointToComp([0, 0])") >= 0);
assert(focusedOrderTest.indexOf("visible bounds centers instead of anchor positions") >= 0);
assert(comprehensiveTest.indexOf("var EXPECTED_TESTS = 54") >= 0);
assert(comprehensiveTest.indexOf(
    'test("Update rejects duplicate managed controls atomically"'
) >= 0);
assert(source.indexOf("function findUniqueEffect(") >= 0);
assert(source.indexOf("function findControllers(") >= 0);
assert(source.indexOf("function validateUpdateControlIdentity(") >= 0);
assert(comprehensiveTest.indexOf("Partial controller creation cleans up its helper") >= 0);
assert(comprehensiveTest.indexOf("Update refuses a changed Cascade Link atomically") >= 0);
assert(comprehensiveTest.indexOf("Update refuses duplicate Cascade Links atomically") >= 0);
assert(comprehensiveTest.indexOf("Remove preserves user content added to Controls") >= 0);
assert(comprehensiveTest.indexOf("Remove preserves a redirected Cascade Link") >= 0);
assert(source.indexOf("function controllerHasUserContent") >= 0);
assert(source.indexOf("function generatedEffectHasUserAnimation") >= 0);

console.log("Cascade smoke checks passed: " + expressionCount + " generated expressions and v7 helpers.");
