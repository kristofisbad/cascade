// Linux/Node smoke test for Cascade.jsx: the property engine against mock
// property trees, the generated expressions evaluated against mock layers,
// and structural rules for the host source.
var assert = require("assert");
var fs = require("fs");
var path = require("path");

var cascadePath = path.resolve(__dirname, "..", "Cascade.jsx");
var source = fs.readFileSync(cascadePath, "utf8");
var selfTest = fs.readFileSync(path.resolve(__dirname, "Cascade-SelfTest.jsx"), "utf8");
var orderTest = fs.readFileSync(path.resolve(__dirname, "Cascade-Order-SelfTest.jsx"), "utf8");
var start = source.indexOf("var PANEL_NAME");
var end = source.indexOf("// ========== SCRIPTUI");
assert(start >= 0, "Could not find the Cascade constants section.");
assert(end > start, "Could not find the end of the testable Cascade section.");

// ---------- AE mocks ----------

var PropertyType = { PROPERTY: 6212, INDEXED_GROUP: 6213, NAMED_GROUP: 6214 };
var PropertyValueType = {
    NO_VALUE: 6412, ThreeD_SPATIAL: 6413, ThreeD: 6414, TwoD_SPATIAL: 6415, TwoD: 6416,
    OneD: 6417, COLOR: 6418, CUSTOM_VALUE: 6419, MARKER: 6420, LAYER_INDEX: 6421,
    MASK_INDEX: 6422, SHAPE: 6423, TEXT_DOCUMENT: 6424
};
var KeyframeInterpolationType = { LINEAR: 6612, BEZIER: 6613, HOLD: 6614 };
function CompItem() {}

function lerp(a, b, f) {
    if (typeof a === "number") return a + (b - a) * f;
    var out = [];
    for (var i = 0; i < a.length; i++) out.push(a[i] + (b[i] - a[i]) * f);
    return out;
}

function prop(spec) {
    var p = {
        propertyType: PropertyType.PROPERTY,
        matchName: spec.matchName,
        name: spec.name || spec.matchName,
        propertyValueType: spec.type || (typeof spec.value === "number" ? PropertyValueType.OneD : PropertyValueType.TwoD),
        canSetExpression: spec.canSetExpression !== false,
        expression: spec.expression || "",
        expressionEnabled: true,
        expressionError: "",
        isDropdownEffect: !!spec.dropdown,
        keys: spec.keys || [],
        staticValue: spec.value,
        get numKeys() { return this.keys.length; },
        get value() { return this.valueAtTime(0, true); },
        keyTime: function (i) { return this.keys[i - 1].time; },
        keyValue: function (i) { return this.keys[i - 1].value; },
        key: function (i) { return { time: this.keys[i - 1].time, value: this.keys[i - 1].value }; },
        keyInInterpolationType: function (i) {
            return this.keys[i - 1].hold ? KeyframeInterpolationType.HOLD : KeyframeInterpolationType.LINEAR;
        },
        keyOutInterpolationType: function (i) { return this.keyInInterpolationType(i); },
        valueAtTime: function (t) {
            var keys = this.keys;
            if (keys.length === 0) return this.staticValue;
            if (t <= keys[0].time) return keys[0].value;
            for (var i = 0; i < keys.length - 1; i++) {
                if (t < keys[i + 1].time) {
                    if (keys[i].hold) return keys[i].value;
                    return lerp(keys[i].value, keys[i + 1].value, (t - keys[i].time) / (keys[i + 1].time - keys[i].time));
                }
            }
            return keys[keys.length - 1].value;
        }
    };
    for (var extra in spec.extra || {}) p[extra] = spec.extra[extra];
    return p;
}

// Groups and layers are callable, like expression property groups.
function group(matchName, name, children, indexed) {
    var g = function (key) { return g.property(key); };
    g.propertyType = indexed ? PropertyType.INDEXED_GROUP : PropertyType.NAMED_GROUP;
    g.matchName = matchName;
    g.displayName = name || matchName;
    attachChildren(g, children);
    return g;
}

function attachChildren(g, children) {
    g.children = children;
    g.numProperties = children.length;
    for (var i = 0; i < children.length; i++) children[i].propertyIndex = i + 1;
    g.property = function (key) {
        if (typeof key === "number") return children[key - 1] || null;
        for (var c = 0; c < children.length; c++) {
            if (children[c].matchName === key) return children[c];
        }
        for (c = 0; c < children.length; c++) {
            if (childName(children[c]) === key) return children[c];
        }
        return null;
    };
}

function childName(child) {
    return typeof child === "function" ? child.displayName : child.name;
}

// Function objects have a read-only `name`, so groups expose displayName
// and the engine's `name` reads go through this wrapper.
function nameable(g) {
    Object.defineProperty(g, "name", { get: function () { return g.displayName; } });
    return g;
}

function namedGroup(matchName, name, children, indexed) {
    var g = group(matchName, name, children, indexed);
    try { nameable(g); } catch (error) {}
    return g;
}

var nextLayerIndex = 1;
function layer(name, children, options) {
    var l = function (key) { return l.property(key); };
    attachChildren(l, children);
    l.index = nextLayerIndex++;
    l.layerName = name;
    try { Object.defineProperty(l, "name", { get: function () { return l.layerName; } }); } catch (error) {}
    l.threeDLayer = !!(options && options.threeD);
    l.comment = "";
    l.locked = false;
    l.containingComp = { id: 1 };
    return l;
}

function transformGroup(children) {
    return namedGroup("ADBE Transform Group", "Transform", children);
}

function effectsGroup(effects) {
    return namedGroup("ADBE Effect Parade", "Effects", effects, true);
}

function blurEffect(name, blur) {
    return namedGroup("ADBE Gaussian Blur 2", name || "Gaussian Blur", [
        prop({ matchName: "ADBE Gaussian Blur 2-0001", name: "Blurriness", value: 0, keys: blur }),
        prop({ matchName: "ADBE Gaussian Blur 2-0002", name: "Blur Dimensions", value: 1, dropdown: true })
    ]);
}

function rectangleContents(groupName, size, color, pathKeys) {
    return namedGroup("ADBE Root Vectors Group", "Contents", [
        namedGroup("ADBE Vector Group", groupName, [
            namedGroup("ADBE Vectors Group", "Contents", [
                namedGroup("ADBE Vector Shape - Rect", "Rectangle Path 1", [
                    prop({ matchName: "ADBE Vector Rect Size", name: "Size", value: [100, 100], keys: size })
                ]),
                namedGroup("ADBE Vector Shape - Group", "Path 1", [
                    prop({ matchName: "ADBE Vector Shape", name: "Path", value: 0, type: PropertyValueType.SHAPE, keys: pathKeys })
                ]),
                namedGroup("ADBE Vector Graphic - Fill", "Fill 1", [
                    prop({ matchName: "ADBE Vector Fill Color", name: "Color", value: [1, 0, 0, 1], type: PropertyValueType.COLOR, keys: color })
                ])
            ], true)
        ])
    ], true);
}

function positionProps(value, keys, separated, separatedKeys) {
    var position = prop({ matchName: "ADBE Position", name: "Position", value: value, keys: separated ? [] : keys,
        type: PropertyValueType.TwoD_SPATIAL, extra: { isSeparationLeader: true, dimensionsSeparated: !!separated } });
    var list = [position];
    for (var k = 0; k < 2; k++) {
        list.push(prop({ matchName: "ADBE Position_" + k, name: k === 0 ? "X Position" : "Y Position", value: value[k],
            keys: separated && separatedKeys ? separatedKeys[k] : [],
            extra: { isSeparationFollower: true, separationLeader: position } }));
    }
    position.getSeparationFollower = function (k) { return list[k + 1]; };
    return list;
}

// ---------- Load the engine ----------

var api = new Function("PropertyType", "PropertyValueType", "KeyframeInterpolationType", "CompItem", "app",
    source.slice(start, end) +
    "\nreturn {" +
    "scanLeader: scanLeader, matchFollower: matchFollower, planRig: planRig," +
    "buildFollowerExpression: buildFollowerExpression, buildLeaderExpression: buildLeaderExpression," +
    "targetExpression: targetExpression, sortPointEntries: sortPointEntries, assignSteps: assignSteps," +
    "detectGrid: detectGrid, clearestGrid: clearestGrid, gridSteps: gridSteps, easeSteps: easeSteps," +
    "parseRigLine: parseRigLine, buildRigLine: buildRigLine, stripRigLine: stripRigLine," +
    "expressionOwnedBy: expressionOwnedBy, expressionIsHold: expressionIsHold," +
    "isOldCascadeExpression: isOldCascadeExpression, isOldRigComment: isOldRigComment," +
    "linkNameFromExpression: linkNameFromExpression, reducedSampleIndexes: reducedSampleIndexes," +
    "changeSampleIndexes: changeSampleIndexes, KIND_ADD: KIND_ADD, KIND_SCALE: KIND_SCALE, KIND_EXACT: KIND_EXACT" +
    "};"
)(PropertyType, PropertyValueType, KeyframeInterpolationType, CompItem, {});

// ---------- Fixture: a leader and its followers ----------

var leader = layer("Leader Card", [
    transformGroup(positionProps([100, 500], [{ time: 0, value: [100, 500] }, { time: 1, value: [100, 300] }]).concat([
        prop({ matchName: "ADBE Scale", name: "Scale", value: [100, 100], keys: [{ time: 0, value: [0, 0] }, { time: 1, value: [100, 100] }] }),
        prop({ matchName: "ADBE Rotate Z", name: "Rotation", value: 0, keys: [{ time: 0.5, value: 0 }] }),
        prop({ matchName: "ADBE Opacity", name: "Opacity", value: 100, keys: [{ time: 0, value: 0 }, { time: 0.5, value: 100 }] })
    ])),
    effectsGroup([blurEffect("Gaussian Blur", [{ time: 0, value: 20 }, { time: 1, value: 0 }])]),
    rectangleContents("Rectangle 1",
        [{ time: 0, value: [50, 50] }, { time: 1, value: [100, 100] }],
        [{ time: 0, value: [0, 0, 1, 1] }, { time: 1, value: [1, 0, 0, 1] }],
        [{ time: 0, value: 0 }, { time: 1, value: 1 }])
]);

function follower(name, position, options) {
    options = options || {};
    var transform = positionProps(position, [], options.separated).concat([
        prop({ matchName: "ADBE Scale", name: "Scale", value: [50, 50] }),
        prop({ matchName: "ADBE Opacity", name: "Opacity", value: 60, expression: options.opacityExpression || "" })
    ]);
    var children = [transformGroup(transform)];
    if (!options.noBlur) children.push(effectsGroup([blurEffect("Gaussian Blur", [])]));
    children.push(rectangleContents(options.rectName || "Rectangle 1", [], [], []));
    return layer(name, children, options);
}

var followerA = follower("Card A", [300, 300]);
var followerB = follower("Card B", [500, 300], { rectName: "Rectangle 2", opacityExpression: "wiggle(1, 5)" });
var followerC = follower("Card C", [700, 300], { separated: true, noBlur: true });

// ---------- Leader scan ----------

var scan = api.scanLeader(leader, "");
function sourceByMatch(matchName) {
    for (var i = 0; i < scan.sources.length; i++) if (scan.sources[i].matchName === matchName) return scan.sources[i];
    return null;
}
assert.strictEqual(scan.sources.length, 6, "six keyed properties are wired");
assert.strictEqual(sourceByMatch("ADBE Rotate Z"), null, "a single key is not animation");
assert.strictEqual(sourceByMatch("ADBE Position").kind, api.KIND_ADD);
assert.strictEqual(sourceByMatch("ADBE Position").combinedPosition, true);
assert.strictEqual(sourceByMatch("ADBE Scale").kind, api.KIND_SCALE);
assert.strictEqual(sourceByMatch("ADBE Opacity").kind, api.KIND_SCALE);
assert.strictEqual(sourceByMatch("ADBE Gaussian Blur 2-0001").kind, api.KIND_ADD);
assert.strictEqual(sourceByMatch("ADBE Vector Rect Size").kind, api.KIND_SCALE);
assert.strictEqual(sourceByMatch("ADBE Vector Fill Color").kind, api.KIND_EXACT);
assert.strictEqual(sourceByMatch("ADBE Position").accessor, '("ADBE Transform Group")("ADBE Position")');
assert.strictEqual(sourceByMatch("ADBE Gaussian Blur 2-0001").accessor,
    '("ADBE Effect Parade")("Gaussian Blur")("ADBE Gaussian Blur 2-0001")');
assert.strictEqual(sourceByMatch("ADBE Vector Rect Size").accessor,
    '("ADBE Root Vectors Group")("Rectangle 1")("ADBE Vectors Group")("Rectangle Path 1")("ADBE Vector Rect Size")');
assert.strictEqual(scan.skipped.length, 1, "the shape path is skipped");
assert(/Path: not copied\.$/.test(scan.skipped[0]), scan.skipped[0]);

// ---------- Follower matching ----------

function targetFor(match, matchName) {
    for (var t = 0; t < match.targets.length; t++) {
        for (var p = 0; p < match.targets[t].parts.length; p++) {
            if (scan.sources[match.targets[t].parts[p].source].matchName === matchName) return match.targets[t];
        }
    }
    return null;
}

var matchA = api.matchFollower(followerA, scan.sources, "");
assert.strictEqual(matchA.targets.length, 6, "a matching follower wires every property");
assert.strictEqual(matchA.skipped.length, 0);

var matchB = api.matchFollower(followerB, scan.sources, "");
assert(targetFor(matchB, "ADBE Vector Rect Size"), "Rectangle 2 matches by match name and position");
assert.strictEqual(targetFor(matchB, "ADBE Opacity"), null, "a user expression is never replaced");
assert(/Opacity: has its own expression\.$/.test(matchB.skipped[0]), matchB.skipped[0]);

var matchC = api.matchFollower(followerC, scan.sources, "");
assert(/Blurriness: no match\.$/.test(matchC.skipped[0]), matchC.skipped.join("|"));
var separatedX = null;
var separatedY = null;
for (var ct = 0; ct < matchC.targets.length; ct++) {
    if (matchC.targets[ct].key === "ADBE Transform Group/ADBE Position_0") separatedX = matchC.targets[ct];
    if (matchC.targets[ct].key === "ADBE Transform Group/ADBE Position_1") separatedY = matchC.targets[ct];
}
assert(separatedX && separatedY, "a combined leader Position drives separated follower X and Y");
assert.deepStrictEqual([separatedX.parts[0].src, separatedX.parts[0].dst], [0, -1]);
assert.deepStrictEqual([separatedY.parts[0].src, separatedY.parts[0].dst], [1, -1]);

var separatedLeader = layer("Separated Leader", [
    transformGroup(positionProps([100, 500], [], true, [[], [{ time: 0, value: 500 }, { time: 1, value: 300 }]]))
]);
var separatedScan = api.scanLeader(separatedLeader, "");
assert.strictEqual(separatedScan.sources.length, 1, "only the keyed Y Position is wired");
assert.strictEqual(separatedScan.sources[0].separated, 1);
var combinedMatch = api.matchFollower(followerA, separatedScan.sources, "");
assert.strictEqual(combinedMatch.targets.length, 1);
assert.strictEqual(combinedMatch.targets[0].key, "ADBE Transform Group/ADBE Position");
assert.deepStrictEqual([combinedMatch.targets[0].parts[0].src, combinedMatch.targets[0].parts[0].dst], [-1, 1]);

// Dropdown Menu Controls are pseudo effects with a unique match name per
// instance, so they match by name and are addressed by index.
function dropdownLayer(name, uid, keys) {
    return layer(name, [effectsGroup([namedGroup("Pseudo/@@" + uid, "Menu", [
        prop({ matchName: "Pseudo/@@" + uid + "-0001", name: "Menu", value: 1, dropdown: true, keys: keys })
    ])])]);
}
var dropdownLeader = dropdownLayer("Menu Leader", "qk79Ggz2Qn+iYY/l9LWCUw", [{ time: 0, value: 1, hold: true }, { time: 1, value: 2, hold: true }]);
var dropdownScan = api.scanLeader(dropdownLeader, "");
assert.strictEqual(dropdownScan.sources.length, 1);
assert.strictEqual(dropdownScan.sources[0].kind, api.KIND_EXACT);
assert.strictEqual(dropdownScan.sources[0].accessor, '("ADBE Effect Parade")("Menu")(1)');
var dropdownMatch = api.matchFollower(dropdownLayer("Menu Card", "i5hE7dvzR+qAbAxfNdFoCQ", []), dropdownScan.sources, "");
assert.strictEqual(dropdownMatch.targets.length, 1, "a dropdown on another layer matches: " + dropdownMatch.skipped.join("|"));

// ---------- Planning ----------

var comp = { time: 0, id: 1 };
var plan = api.planRig(comp, leader, [followerA, leader, followerB, followerC], "left", "off", null, "rig_1", null);
assert.strictEqual(plan.startAtLayout, false, "followers at the leader's last key are an intro");
assert.deepStrictEqual(plan.range, [0, 1]);
assert.strictEqual(plan.leaderStep, 0, "the left-most layer plays first");
var planSteps = [];
for (var pe = 0; pe < plan.entries.length; pe++) planSteps.push(plan.entries[pe].step);
assert.deepStrictEqual(planSteps, [1, 0, 2, 3]);
assert.strictEqual(plan.entries[1].targets.length, 0, "Loop Off gives the leader no expressions");
var loopPlan = api.planRig(comp, leader, [followerA, leader], "left", "wave", null, "rig_1", null);
assert.strictEqual(loopPlan.entries[1].targets.length, 6, "Loop gives the leader one loop per property");

var outroLeader = layer("Outro Leader", [
    transformGroup(positionProps([100, 300], [{ time: 0, value: [100, 300] }, { time: 1, value: [100, 500] }]))
]);
var outroPlan = api.planRig(comp, outroLeader, [outroLeader, followerA], "left", "off", null, "rig_2", null);
assert.strictEqual(outroPlan.startAtLayout, true, "followers at the leader's first key start at the layout");

assert.throws(function () {
    api.planRig(comp, layer("Still", [transformGroup(positionProps([0, 0], []))]), [followerA], "left", "off", null, "x", null);
}, function (error) { return error.cascadeShort === "Animate one layer first."; });

// ---------- Generated expressions ----------

var FPS = 25;
var controls = {
    delay: 4,
    startAtLayout: 0,
    leader: leader
};
var controller = layer("Cascade Controls", []);
controller.effect = function (name) {
    return function () {
        if (name === "Leader") return controls.leader;
        var current = name === "Delay" ? controls.delay : controls.startAtLayout;
        // Controls are Property objects in AE: always truthy, valueOf reads them.
        return { value: current, valueOf: function () { return current; } };
    };
};

function evaluate(expression, host, property, time) {
    var fn = new Function("value", "time", "effect", "thisComp", "thisLayer", "valueAtTime",
        expression + "\nreturn cascadeOut;");
    return fn(property.valueAtTime(time, true), time,
        function (name) { return function () { return name === "Cascade Link" ? controller : null; }; },
        { frameDuration: 1 / FPS }, host,
        function (t) { return property.valueAtTime(t, true); });
}

function near(actual, expected, message) {
    if (typeof expected === "number") {
        assert(Math.abs(actual - expected) < 0.0001, message + ": expected " + expected + ", got " + actual);
        return;
    }
    assert.strictEqual(actual.length, expected.length, message + ": dimensions");
    for (var i = 0; i < expected.length; i++) {
        assert(Math.abs(actual[i] - expected[i]) < 0.0001,
            message + ": component " + i + " expected " + expected[i] + ", got " + actual[i]);
    }
}

function followerExpression(planned, entryIndex, matchName, key) {
    var entry = planned.entries[entryIndex];
    for (var t = 0; t < entry.targets.length; t++) {
        var target = entry.targets[t];
        if (key && target.key !== key) continue;
        if (target.leaderSource !== undefined) {
            if (planned.sources[target.leaderSource].matchName === matchName) {
                return { target: target, text: api.targetExpression(planned, entry, target, "rig_1", "Cascade Link") };
            }
            continue;
        }
        if (planned.sources[target.parts[0].source].matchName === matchName) {
            return { target: target, text: api.targetExpression(planned, entry, target, "rig_1", "Cascade Link") };
        }
    }
    return null;
}

function propertyAt(host, pathIndexes) {
    var current = host;
    for (var i = 0; i < pathIndexes.length; i++) current = current.property(pathIndexes[i]);
    return current;
}

var expressionCount = 0;
function run(planned, entryIndex, matchName, time, key) {
    var built = followerExpression(planned, entryIndex, matchName, key);
    assert(built, "no expression for " + matchName);
    assert.strictEqual(built.text.indexOf("// Cascade:v9:rig_1:"), 0);
    assert.strictEqual(/NaN|undefined/.test(built.text), false, "expression literals are complete");
    var host = planned.entries[entryIndex].layer;
    expressionCount++;
    return evaluate(built.text, host, propertyAt(host, built.target.path), time);
}

// Card A is step 1, the leader step 0: Card A plays 4 frames later.
var delay = 4 / FPS;
near(run(plan, 0, "ADBE Position", 0), [300, 500], "intro starts displaced by the leader's change");
near(run(plan, 0, "ADBE Position", delay), [300, 500], "a later layer waits for its delay");
near(run(plan, 0, "ADBE Position", delay + 0.5), [300, 400], "mid animation copies the leader's change");
near(run(plan, 0, "ADBE Position", 3), [300, 300], "the animation ends on the follower's own layout");
near(run(plan, 0, "ADBE Scale", delay + 0.5), [25, 25], "Scale is proportional to the follower's own value");
near(run(plan, 0, "ADBE Opacity", delay), 0, "Opacity fades from 0");
near(run(plan, 0, "ADBE Opacity", delay + 0.25), 30, "a 60% follower fades 0 to 60");
near(run(plan, 0, "ADBE Gaussian Blur 2-0001", delay), 20, "Blur is additive");
near(run(plan, 0, "ADBE Vector Fill Color", delay + 0.5), [0.5, 0, 0.5, 1], "Colors are exact");
near(run(plan, 0, "ADBE Vector Rect Size", delay), [50, 50], "Rectangle Size is proportional");
near(run(plan, 3, "ADBE Position", 3 * delay + 0.5, "ADBE Transform Group/ADBE Position_1"), 400,
    "separated Y follows the leader's Y");
near(run(plan, 3, "ADBE Position", 3 * delay + 0.5, "ADBE Transform Group/ADBE Position_0"), 700,
    "separated X keeps the follower's own X");

controls.startAtLayout = 1;
near(run(plan, 0, "ADBE Position", delay), [300, 300], "Start at layout begins at the follower's layout");
near(run(plan, 0, "ADBE Position", 3), [300, 100], "Start at layout ends displaced");
near(run(plan, 0, "ADBE Scale", delay), [50, 50], "Scale starts at the follower's own value");
controls.startAtLayout = 0;

// Card A was placed before the leader in a right-to-left order.
var rightPlan = api.planRig(comp, leader, [followerA, leader], "right", "off", null, "rig_1", null);
assert.deepStrictEqual([rightPlan.entries[0].step, rightPlan.entries[1].step], [0, 1]);
near(run(rightPlan, 0, "ADBE Position", 0.5 - delay), [300, 400], "layers before the leader play earlier");

var wavePlan = api.planRig(comp, leader, [followerA, leader], "left", "wave", null, "rig_1", null);
near(run(wavePlan, 0, "ADBE Position", delay + 0.25), [300, 450], "Wave plays the first period");
near(run(wavePlan, 0, "ADBE Position", delay + 1.25), [300, 450], "Wave repeats every leader period");
near(run(wavePlan, 0, "ADBE Position", delay - 0.25), [300, 350], "Wave is already running at the comp start");
near(run(wavePlan, 1, "ADBE Position", 0.5), [100, 400], "the leader plays its keys inside its range");
near(run(wavePlan, 1, "ADBE Position", 1.25), [100, 450], "the leader loops with the followers");
near(run(wavePlan, 1, "ADBE Opacity", 0.75), 100, "the shared range keeps short properties in sync");
near(run(wavePlan, 1, "ADBE Opacity", 1.25), 50, "short properties loop on the shared range");

var seqPlan = api.planRig(comp, leader, [followerA, leader, followerB], "left", "seq", null, "rig_1", null);
var cycle = 1 + 3 * delay;
near(run(seqPlan, 0, "ADBE Position", delay + 1), [300, 300], "Seq: the follower finishes");
near(run(seqPlan, 0, "ADBE Position", cycle - 0.01), [300, 300], "Seq: finished layers hold until the restart");
near(run(seqPlan, 0, "ADBE Position", cycle + 0.01), [300, 500], "Seq: everyone restarts together");
near(run(seqPlan, 0, "ADBE Position", cycle + delay + 0.5), [300, 400], "Seq: the second cycle repeats the first");
near(run(seqPlan, 1, "ADBE Position", cycle + 0.5), [100, 400], "Seq: the leader loops with the sequence");

controls.delay = 0;
near(run(plan, 0, "ADBE Position", 0.5), [300, 400], "Delay 0 plays every layer together");
controls.delay = 4;

controls.leader = controller;
near(run(plan, 0, "ADBE Position", 0.5), [300, 300], "a deleted leader falls back to the own value");
controls.leader = followerA;
near(run(plan, 0, "ADBE Position", 0.5), [300, 300], "a leader pointing at the follower itself falls back");
controls.leader = leader;

var userExpressionLeader = layer("Pingpong Leader", [
    transformGroup(positionProps([100, 500], [{ time: 0, value: [100, 500] }, { time: 1, value: [100, 300] }]))
]);
userExpressionLeader.property("ADBE Transform Group").property("ADBE Position").expression = "loopOut(\"pingpong\")";
var userPlan = api.planRig(comp, userExpressionLeader, [userExpressionLeader, followerA], "left", "wave", null, "rig_1", null);
assert.strictEqual(userPlan.entries[0].targets.length, 0, "a leader property with a user expression is left alone");
assert(/copied without Cascade looping/.test(userPlan.skipped.join("|")));
var disabledLeader = layer("Disabled Leader", [
    transformGroup(positionProps([100, 500], [{ time: 0, value: [100, 500] }, { time: 1, value: [100, 300] }]))
]);
var disabledPosition = disabledLeader.property("ADBE Transform Group").property("ADBE Position");
disabledPosition.expression = "loopOut(\"pingpong\")";
disabledPosition.expressionEnabled = false;
var disabledPlan = api.planRig(comp, disabledLeader, [disabledLeader, followerA], "left", "wave", null, "rig_1", null);
assert.strictEqual(disabledPlan.entries[0].targets.length, 0, "a leader property with a disabled user expression is left alone");
assert(/Position: has its own expression/.test(disabledPlan.skipped.join("|")), "the disabled expression is reported");
var disabledFollowerText = disabledPlan.entries.slice(1).map(function (entry) {
    return entry.targets.map(function (target) {
        return api.targetExpression(disabledPlan, entry, target, "rig_1", "Cascade Link");
    }).join("\n");
}).join("\n");
assert(/valueAtTime\(cascadeShiftTime\)/.test(disabledFollowerText) && !/valueAtTime\(cascadeLoopTime\)/.test(disabledFollowerText),
    "followers of an unlooped leader property do not loop either");

controls.leader = userExpressionLeader;
near(run(userPlan, 1, "ADBE Position", delay + 1.25), [300, 300], "user-expression properties are copied without Cascade looping");
controls.leader = leader;

var holdExpression = api.buildFollowerExpression({
    instanceId: "rig_1", key: "k", linkName: "Cascade Link", step: 1, leaderStep: 0, maxStep: 1, loopId: "off",
    sources: [{ accessor: "(1)", kind: api.KIND_EXACT, hold: true, userExpression: false }],
    parts: [{ source: 0, src: -1, dst: -1 }]
});
assert(api.expressionIsHold(holdExpression), "discrete properties are marked for Hold baking");
new Function("value", "time", "effect", "thisComp", "thisLayer", "valueAtTime", holdExpression);

// ---------- Ordering ----------

var pointEntries = [
    { layer: { index: 5, name: "topLeft" }, x: 50, y: 50 },
    { layer: { index: 4, name: "center" }, x: 300, y: 300 },
    { layer: { index: 3, name: "topRight" }, x: 550, y: 60 },
    { layer: { index: 2, name: "bottomRight" }, x: 550, y: 550 },
    { layer: { index: 1, name: "bottomLeft" }, x: 50, y: 540 }
];
function pointNames(orderId, origin) {
    var sorted = api.sortPointEntries(pointEntries, orderId, origin);
    var names = [];
    for (var i = 0; i < sorted.length; i++) names.push(sorted[i].layer.name);
    return names;
}
assert.deepStrictEqual(pointNames("left"), ["topLeft", "bottomLeft", "center", "topRight", "bottomRight"]);
assert.deepStrictEqual(pointNames("right"), ["topRight", "bottomRight", "center", "topLeft", "bottomLeft"]);
assert.deepStrictEqual(pointNames("top"), ["topLeft", "topRight", "center", "bottomLeft", "bottomRight"]);
assert.deepStrictEqual(pointNames("bottom"), ["bottomRight", "bottomLeft", "center", "topRight", "topLeft"]);
assert.deepStrictEqual(pointNames("center"), ["center", "bottomLeft", "topRight", "topLeft", "bottomRight"]);
assert.deepStrictEqual(pointNames("edges"), ["topLeft", "bottomRight", "bottomLeft", "topRight", "center"]);
assert.deepStrictEqual(pointNames("leader", [550, 60]), ["topRight", "center", "bottomRight", "topLeft", "bottomLeft"]);

var orderLayers = [followerA, leader, followerB, followerC];
var orderIds = ["left", "right", "center", "edges", "top", "bottom", "leader", "random"];
for (var o = 0; o < orderIds.length; o++) {
    var steps = api.assignSteps(comp, orderLayers, orderIds[o], leader, null).slice().sort();
    assert.deepStrictEqual(steps, [0, 1, 2, 3], orderIds[o] + " assigns unique steps");
}
var preserved = {};
preserved[String(followerA.index)] = 2;
preserved[String(leader.index)] = 0;
preserved[String(followerB.index)] = 1;
var keptSteps = api.assignSteps(comp, orderLayers, "random", leader, preserved);
assert.deepStrictEqual(keptSteps, [2, 0, 1, 3], "Random keeps its steps and adds new layers last");

// ---------- Grid and Gaps ----------

function near(actual, expected, message) {
    assert.strictEqual(actual.length, expected.length, message);
    for (var n = 0; n < actual.length; n++) {
        assert(Math.abs(actual[n] - expected[n]) < 0.0002, message + ": got " + actual.join(", "));
    }
}
function gridPoints(columns, rows, pitchX, pitchY) {
    var points = [];
    for (var r = 0; r < rows; r++) {
        for (var c = 0; c < columns; c++) points.push([100 + c * pitchX, 100 + r * pitchY]);
    }
    return points;
}

// 3 x 3 with wide cells: a cell counts 1 in both directions.
var square = api.detectGrid(gridPoints(3, 3, 300, 100));
assert.deepStrictEqual([square.columns, square.rows, square.cells], [3, 3, 9]);
near(api.gridSteps(square, "left", "on", 0), [0, 1, 2, 0, 1, 2, 0, 1, 2], "left steps by column");
near(api.gridSteps(square, "right", "on", 0), [2, 1, 0, 2, 1, 0, 2, 1, 0], "right steps by column");
near(api.gridSteps(square, "top", "on", 0), [0, 0, 0, 1, 1, 1, 2, 2, 2], "top steps by row");
near(api.gridSteps(square, "bottom", "x", 0), [2, 2, 2, 1, 1, 1, 0, 0, 0], "bottom keeps its own axis");
var d = Math.SQRT2;
near(api.gridSteps(square, "center", "on", 0), [d, 1, d, 1, 0, 1, d, 1, d], "center rings");
near(api.gridSteps(square, "edges", "on", 0), [0, d - 1, 0, d - 1, d, d - 1, 0, d - 1, 0], "edges reverse center");
near(api.gridSteps(square, "center", "x", 0), [1, 0, 1, 1, 0, 1, 1, 0, 1], "center by column");
near(api.gridSteps(square, "center", "y", 0), [1, 1, 1, 0, 0, 0, 1, 1, 1], "center by row");
near(api.gridSteps(square, "leader", "on", 0),
    [0, 1, 2, 1, d, Math.sqrt(5), 2, Math.sqrt(5), 2 * d], "leader spreads from its own cell");
near(api.gridSteps(square, "leader", "x", 8), [2, 1, 0, 2, 1, 0, 2, 1, 0], "leader by column");

// Hand-placed layers, a short last row, and a missing cell.
var loose = gridPoints(4, 3, 120, 120).slice(0, 10);
for (var lp = 0; lp < loose.length; lp++) loose[lp] = [loose[lp][0] + (lp % 3) * 6, loose[lp][1] - (lp % 2) * 9];
var looseGrid = api.detectGrid(loose);
assert.deepStrictEqual([looseGrid.columns, looseGrid.rows], [4, 3], "small offsets stay on their lines");
near(looseGrid.x, [0, 1, 2, 3, 0, 1, 2, 3, 0, 1], "loose columns");
near(looseGrid.y, [0, 0, 0, 0, 1, 1, 1, 1, 2, 2], "loose rows");

// A centered shorter row sits half a cell in, whatever the cell's shape.
var centered = gridPoints(4, 1, 300, 100).concat([[250, 200], [550, 200], [850, 200]]).concat(gridPoints(4, 1, 300, 100));
for (var cr = 7; cr < 11; cr++) centered[cr] = [centered[cr][0], 300];
var centeredGrid = api.detectGrid(centered);
near(centeredGrid.x, [0, 1, 2, 3, 0.5, 1.5, 2.5, 0, 1, 2, 3], "offset row keeps half cells");
near(centeredGrid.y, [0, 0, 0, 0, 1, 1, 1, 2, 2, 2, 2], "offset rows still count one each");

// Overlapping rows, one line, equal positions, and one or two layers.
near(api.detectGrid([[0, 5], [20, 5], [40, 5], [60, 5]]).x, [0, 1, 2, 3], "tightly overlapping row");
var stacked = api.detectGrid([[0, 0], [0, 0], [100, 0], [100, 0]]);
near(api.gridSteps(stacked, "left", "on", 0), [0, 0, 1, 1], "equal positions share a step");
near(api.gridSteps(api.detectGrid([[7, 7], [7, 7], [7, 7]]), "center", "on", 0), [0, 0, 0], "one spot has no steps");
near(api.gridSteps(api.detectGrid([[7, 7]]), "left", "on", 0), [0], "one layer");
near(api.gridSteps(api.detectGrid([[500, 20], [100, 24]]), "left", "on", 0), [1, 0], "two layers");

// The clearest pose wins, so a leader out of place does not add lines.
var away = gridPoints(3, 2, 100, 100);
away[0] = [100, 400];
assert.strictEqual(api.clearestGrid([away, gridPoints(3, 2, 100, 100)]).rows, 2);
assert.strictEqual(api.clearestGrid([gridPoints(3, 2, 0, 0), gridPoints(3, 2, 100, 100)]).cells, 6);

near(api.easeSteps([0, 1, 2, 3, 4], "even"), [0, 1, 2, 3, 4], "even gaps change nothing");
near(api.easeSteps([0, 1, 2, 3, 4], "grow"), [0, 0.25, 1, 2.25, 4], "growing gaps");
near(api.easeSteps([4, 3, 2, 1, 0], "shrink"), [4, 3.75, 3, 1.75, 0], "shrinking gaps");
near(api.easeSteps([0, 1, 2, 3, 4], "ends"), [0, 0.5, 2, 3.5, 4], "tight ends");
near(api.easeSteps([0, 1], "grow"), [0, 1], "two layers keep their delay");
near(api.easeSteps([0, 0], "grow"), [0, 0], "no spread stays put");

// ---------- Ownership ----------

var rigLine = api.buildRigLine({ id: "rig_1", role: "member", step: 2, link: "Cascade Link 2" });
var parsed = api.parseRigLine("User note\n" + rigLine);
assert.strictEqual(rigLine.indexOf("CascadeRig:v9;"), 0);
assert.strictEqual(parsed.id, "rig_1");
assert.strictEqual(api.buildRigLine({ id: "a", role: "controller", order: "left", loop: "off", grid: "off", gaps: "even", wired: 1 }),
    "CascadeRig:v9;id=a;role=controller;order=left;loop=off;wired=1;", "the defaults leave the rig line as it was");
assert.strictEqual(api.parseRigLine(api.buildRigLine({ id: "a", role: "controller", grid: "x", gaps: "ends" })).gaps, "ends");
assert.strictEqual(parsed.step, "2");
assert.strictEqual(parsed.link, "Cascade Link 2");
assert.strictEqual(api.stripRigLine("User note\n" + rigLine), "User note");
assert.strictEqual(api.parseRigLine("CascadeRig:v8;id=old;role=target;"), null);
assert.strictEqual(api.isOldRigComment("CascadeRig:v8;id=old;role=target;"), true);
assert.strictEqual(api.isOldRigComment(rigLine), false);
assert.strictEqual(api.isOldCascadeExpression("// Cascade:v8:rig:y\nvalue;"), true);
assert.strictEqual(api.isOldCascadeExpression("// StaggeredWaveAnimator:v4\nvalue;"), true);
assert.strictEqual(api.isOldCascadeExpression("// Cascade:v9:rig:k\nvalue;"), false);
assert.strictEqual(api.expressionOwnedBy("// Cascade:v9:rig_1:a/b\nvalue;", "rig_1"), true);
assert.strictEqual(api.expressionOwnedBy("// Cascade:v9:rig_10:a/b\nvalue;", "rig_1"), false);
assert.strictEqual(api.expressionOwnedBy("value;", ""), false);
var built = followerExpression(plan, 0, "ADBE Position");
assert.strictEqual(api.linkNameFromExpression(built.text), "Cascade Link");

// ---------- Bake reduction ----------

assert.deepStrictEqual(api.reducedSampleIndexes([0, 1, 2], [5, 5, 5], 0.01), [0]);
assert.deepStrictEqual(api.reducedSampleIndexes([0, 1, 2], [0, 5, 10], 0.01), [0, 2]);
assert.deepStrictEqual(api.reducedSampleIndexes([0, 1, 2], [0, 10, 0], 0.01), [0, 1, 2]);
assert.deepStrictEqual(api.changeSampleIndexes([1, 1, 2, 2, 1]), [0, 2, 4]);

// ---------- Host source rules ----------

assert(!/[^\x00-\x7F]/.test(source), "Host source uses \\uXXXX escapes for non-ASCII text");
assert(!/\b(let|const)\s/.test(source), "Host source is ES3: no let/const");
assert(source.indexOf("=>") === -1, "Host source is ES3: no arrow functions");
assert(!/\.(forEach|map|filter|reduce|some|every|trim)\(/.test(source), "Host source is ES3: no ES5 helpers");
assert(source.indexOf("JSON.") === -1 && source.indexOf("Object.keys") === -1);
assert(source.indexOf("app.scheduleTask") === -1, "no polling");
assert(source.indexOf("mouseover") === -1 && source.indexOf("mousemove") === -1);
assert(source.indexOf("comp.layers.addShape()") >= 0, "Controls is a source-free Shape layer");
assert(source.indexOf("app.endUndoGroup();") >= 0);
assert(source.indexOf("Bake the work area and remove the live rig?") >= 0);
assert.strictEqual((source.match(/confirm\(/g) || []).length, 1);
assert(source.indexOf('"Cascade:v8') === -1 && source.indexOf("CascadeRig:v8") === -1, "v8 ownership is not adopted");
assert(!/(actionButton|bakeButton|removeButton)\.enabled\s*=/.test(source), "Panel buttons are never disabled");
assert(source.indexOf("labelAtMousedown = actionButton.text;") >= 0 &&
    source.indexOf("clickedLabel !== actionLabel(context)") >= 0,
    "A click on a relabeled Create/Update must not run the other action");
assert(!/v9|v8/.test(source.slice(source.indexOf("function buildPanel"), source.indexOf("__CASCADE_TEST_MODE__"))),
    "The panel shows no version number");

assert(selfTest.indexOf("AE_SELFTEST") >= 0 && orderTest.indexOf("AE_SELFTEST") >= 0,
    "Both harnesses follow the unattended runner contract");
assert(selfTest.indexOf("app.newProject") === -1 && orderTest.indexOf("app.newProject") === -1);

// ---------- Library mode and createRigCore ----------

var undoBeginCalls = 0;
var undoEndCalls = 0;
var mockDollar = { global: {} };
var mockApp = {
    beginUndoGroup: function () { undoBeginCalls++; },
    endUndoGroup: function () { undoEndCalls++; }
};
function MockWindow() { throw new Error("Library mode must not create a Window"); }
function MockPanel() {}
function mockAlert(message) { throw new Error("Library mode must not call alert: " + message); }

var lib = new Function(
    "PropertyType", "PropertyValueType", "KeyframeInterpolationType", "CompItem",
    "Window", "Panel", "alert", "$", "app",
    "var CASCADE_LIBRARY = {};\n" + source + "\nreturn CASCADE_LIBRARY;"
)(PropertyType, PropertyValueType, KeyframeInterpolationType, CompItem,
    MockWindow, MockPanel, mockAlert, mockDollar, mockApp);

assert.strictEqual(lib.version, 9, "Library exports major version 9");
assert.strictEqual(typeof lib.createRigCore, "function");
assert.strictEqual(typeof lib.validateRig, "function");
assert.strictEqual(typeof lib.findController, "function");
assert.strictEqual(typeof lib.findControllers, "function");
assert.strictEqual(typeof lib.findRigMembers, "function");
assert.strictEqual(typeof lib.parseRigLine, "function");

// withUndoGroup shares one depth on $.global, so a group nested inside another
// tool's group (or a Motion MCP batch) never reaches AE, and a throw restores it.
(function () {
    var match = source.match(/    function withUndoGroup\(name, callback\) \{[\s\S]*?\n    \}\n/);
    assert(match, "withUndoGroup is defined");
    var calls = { begin: 0, end: 0 };
    var dollar = { global: {} };
    var withUndoGroup = new Function("$", "app", match[0] + "return withUndoGroup;")(dollar, {
        beginUndoGroup: function () { calls.begin++; },
        endUndoGroup: function () { calls.end++; }
    });
    withUndoGroup("outer", function () {
        withUndoGroup("inner", function () {});
        try { withUndoGroup("inner", function () { throw new Error("boom"); }); } catch (error) {}
    });
    assert.deepStrictEqual(calls, { begin: 1, end: 1 }, "only the outermost undo group reaches AE");
    assert.strictEqual(dollar.global.__aeUndoDepth, 0, "the shared undo depth returns to 0");
    try { withUndoGroup("x", function () { throw new Error("boom"); }); } catch (error) {}
    assert.deepStrictEqual(calls, { begin: 2, end: 2 }, "a throwing action still closes its group");
    dollar.global.__aeUndoDepth = 1;
    withUndoGroup("x", function () {});
    assert.deepStrictEqual(calls, { begin: 2, end: 2 }, "an outer group held elsewhere is respected");
}());
assert.strictEqual(typeof lib.layerRigId, "function");
assert.strictEqual(typeof lib.expressionOwnedBy, "function");

function makeEffectProp(initialValue) {
    return {
        value: initialValue,
        numKeys: 0,
        expression: "",
        setValue: function (v) { this.value = v; }
    };
}

function makeMockEffect(matchName, name) {
    var eff = {
        matchName: matchName,
        name: name || matchName,
        propertyIndex: 1,
        props: [makeEffectProp(matchName === "ADBE Layer Control" ? null : 0)],
        property: function (idx) { return this.props[idx - 1] || null; },
        moveTo: function (newIdx) {
            if (!eff._parade) return;
            var arr = eff._parade.children;
            var cur = arr.indexOf(eff);
            if (cur >= 0) {
                arr.splice(cur, 1);
                arr.splice(newIdx - 1, 0, eff);
                for (var i = 0; i < arr.length; i++) arr[i].propertyIndex = i + 1;
            }
        },
        remove: function () {
            if (!eff._parade) return;
            var arr = eff._parade.children;
            var cur = arr.indexOf(eff);
            if (cur >= 0) {
                arr.splice(cur, 1);
                eff._parade.numProperties = arr.length;
                for (var i = 0; i < arr.length; i++) arr[i].propertyIndex = i + 1;
            }
        }
    };
    return eff;
}

function makeMutableEffectsGroup() {
    var g = effectsGroup([]);
    g.canAddProperty = function (matchName) {
        return matchName === "ADBE Layer Control" ||
            matchName === "ADBE Slider Control" ||
            matchName === "ADBE Checkbox Control";
    };
    g.addProperty = function (matchName) {
        var eff = makeMockEffect(matchName, matchName);
        eff._parade = g;
        g.children.push(eff);
        g.numProperties = g.children.length;
        eff.propertyIndex = g.children.length;
        return eff;
    };
    return g;
}

function makeLibLayer(name, posKeys, posValue) {
    var l = layer(name, [
        transformGroup(positionProps(posValue, posKeys)),
        makeMutableEffectsGroup()
    ]);
    l.selected = false;
    return l;
}

function makeMockComp(initialLayers) {
    var compLayers = initialLayers.slice();
    function syncIndexes() {
        for (var i = 0; i < compLayers.length; i++) compLayers[i].index = i + 1;
    }
    syncIndexes();
    var comp = new CompItem();
    comp.id = 42;
    comp.time = 0;
    Object.defineProperty(comp, "numLayers", { get: function () { return compLayers.length; } });
    Object.defineProperty(comp, "selectedLayers", {
        get: function () {
            var out = [];
            for (var i = 0; i < compLayers.length; i++) if (compLayers[i].selected) out.push(compLayers[i]);
            return out;
        }
    });
    comp.layer = function (i) { return compLayers[i - 1]; };
    comp.layers = {
        addShape: function () {
            var ctl = makeLibLayer("Shape Layer", [], [0, 0]);
            ctl.remove = function () {
                var idx = compLayers.indexOf(ctl);
                if (idx >= 0) compLayers.splice(idx, 1);
                syncIndexes();
            };
            // Simulate AE's addShape() auto-selecting the newly added layer.
            for (var i = 0; i < compLayers.length; i++) compLayers[i].selected = false;
            ctl.selected = true;
            compLayers.unshift(ctl);
            syncIndexes();
            return ctl;
        }
    };
    for (var i = 0; i < compLayers.length; i++) compLayers[i].containingComp = comp;
    return comp;
}

var libLeader = makeLibLayer("Lib Leader", [{ time: 0, value: [100, 500] }, { time: 1, value: [100, 300] }], [100, 500]);
var libFollowerA = makeLibLayer("Lib Follower A", [], [300, 300]);
var libFollowerB = makeLibLayer("Lib Follower B", [], [500, 300]);
var libComp = makeMockComp([libLeader, libFollowerA, libFollowerB]);
libFollowerA.selected = true;

var libResult = lib.createRigCore(libComp, [libLeader, libFollowerA, libFollowerB], "left", "off");
assert.strictEqual(undoBeginCalls, 0, "createRigCore opens no undo group");
assert.strictEqual(undoEndCalls, 0, "createRigCore closes no undo group");
assert.strictEqual(libResult.count, 3);
assert.strictEqual(libResult.wired, 1);
assert.strictEqual(libResult.leader, libLeader);
assert.strictEqual(libResult.layers.length, 3);
assert(libResult.controller, "createRigCore returns the created controller layer");
assert.strictEqual(libComp.selectedLayers.length, 1, "createRigCore preserves layer selection");
assert.strictEqual(libComp.selectedLayers[0], libFollowerA);

var validated = lib.validateRig(libComp, libResult.instanceId, true);
assert.strictEqual(validated.controller, libResult.controller);
assert.strictEqual(validated.leader, libLeader);
assert.strictEqual(validated.members.length, 3);
assert.strictEqual(lib.findController(libComp, libResult.instanceId), libResult.controller);
assert.strictEqual(lib.findRigMembers(libComp, libResult.instanceId, false).length, 3);
assert.strictEqual(lib.layerRigId(libResult.controller), libResult.instanceId);
assert.strictEqual(lib.parseRigLine(libResult.controller.comment).role, "controller");

// Forced rollback in createRigCore
var rbLeader = makeLibLayer("RB Leader", [{ time: 0, value: [100, 500] }, { time: 1, value: [100, 300] }], [100, 500]);
var rbFollower = makeLibLayer("RB Follower", [], [300, 300]);
var rbComp = makeMockComp([rbLeader, rbFollower]);
rbFollower.selected = true;
mockDollar.global.__CASCADE_TEST_FAIL__ = "Create Cascade";
assert.throws(function () {
    lib.createRigCore(rbComp, [rbLeader, rbFollower], "left", "off");
}, /Forced test failure\./);
mockDollar.global.__CASCADE_TEST_FAIL__ = null;
assert.strictEqual(undoBeginCalls, 0, "rolled-back createRigCore opens no undo group");
assert.strictEqual(rbComp.numLayers, 2, "rollback removes the created controller");
assert.strictEqual(rbFollower.property("ADBE Transform Group").property("ADBE Position").expression, "",
    "rollback clears follower expressions");
assert.strictEqual(rbFollower.comment, "", "rollback restores follower comment");
assert.deepStrictEqual(rbComp.selectedLayers, [rbFollower], "rollback preserves layer selection");

// Grid and Gaps through createRigCore: the leader slides in from below, so
// only its layout pose is on the grid.
function gridRig(orderId, loopId, spread) {
    var layers = [];
    var points = gridPoints(3, 2, 200, 100);
    for (var i = 0; i < points.length; i++) {
        layers.push(makeLibLayer("Cell " + i, i === 0 ?
            [{ time: 0, value: [points[0][0], 900] }, { time: 1, value: points[0] }] : [], points[i]));
    }
    var gridComp = makeMockComp(layers);
    var result = lib.createRigCore(gridComp, layers, orderId, loopId, spread);
    result.steps = [];
    for (i = 0; i < layers.length; i++) result.steps.push(Number(lib.parseRigLine(layers[i].comment).step));
    result.data = lib.parseRigLine(result.controller.comment);
    result.expression = layers[5].property("ADBE Transform Group").property("ADBE Position").expression;
    return result;
}
var plain = gridRig("left", "seq");
assert.deepStrictEqual(plain.steps.slice().sort(), [0, 1, 2, 3, 4, 5], "without spread every layer has its own step");
assert(plain.grid === null && plain.data.grid === undefined && plain.data.gaps === undefined);
var onGrid = gridRig("left", "seq", { grid: "on" });
assert.deepStrictEqual(onGrid.steps, [0, 1, 2, 0, 1, 2]);
assert.deepStrictEqual([onGrid.grid.columns, onGrid.grid.rows, onGrid.data.grid], [3, 2, "on"]);
assert(onGrid.expression.indexOf("p + (2 + 1) * d") >= 0, "Seq waits for the last column, not for six layers");
near(gridRig("left", "off", { gaps: "grow" }).steps.sort(), [0, 0.2, 0.8, 1.8, 3.2, 5], "Gaps works without Grid");
assert.deepStrictEqual(gridRig("random", "off", { grid: "on" }).steps.sort(), [0, 1, 2, 3, 4, 5], "Random ignores Grid");
assert.throws(function () { gridRig("left", "off", { grid: "diagonal" }); }, /valid Cascade grid/);
assert.throws(function () { gridRig("center", "off", { grid: "y" }); }, /equally far/, "equal distances are refused");

console.log("Cascade smoke checks passed: " + expressionCount + " generated expressions evaluated.");
