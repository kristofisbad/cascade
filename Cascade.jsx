// Run via File > Scripts > Run Script File...
// Or place in Support Files/Scripts/ScriptUI Panels and restart After Effects.
// Cascade v8

(function Cascade(thisObj) {

    // ========== CONSTANTS ==========

    var PANEL_NAME = "Cascade";
    var EXPRESSION_TAG = "// Cascade:v8";
    var RIG_LINE_PREFIX = "CascadeRig:v8;";
    var CONTROL_NAME = "Cascade Controls";
    var LINK_NAME = "Cascade Link";
    var ANIMATION_NAME = "Progress";
    var DELAY_NAME = "Delay";
    var DEFAULT_DELAY_FRAMES = 4;
    var DEFAULT_DURATION = 1.0;
    var MAX_BAKE_SAMPLES = 20000;
    var instanceCounter = 0;

    var PROPERTY_DEFS = [
        {
            id: "y",
            label: "Y",
            effectName: "Y",
            effectMatchName: "ADBE Slider Control",
            defaultAmount: 50,
            tolerance: 0.1
        },
        {
            id: "scale",
            label: "Scale",
            effectName: "Scale",
            effectMatchName: "ADBE Slider Control",
            defaultAmount: 10,
            tolerance: 0.05
        },
        {
            id: "rotation",
            label: "Rotation",
            effectName: "Rotation",
            effectMatchName: "ADBE Angle Control",
            defaultAmount: 30,
            tolerance: 0.1
        },
        {
            id: "opacity",
            label: "Opacity",
            effectName: "Opacity",
            effectMatchName: "ADBE Slider Control",
            defaultAmount: -50,
            tolerance: 0.05
        }
    ];

    var ORDER_DEFS = [
        { id: "left", label: "Left \u2192 Right" },
        { id: "right", label: "Right \u2192 Left" },
        { id: "center", label: "Center \u2192 Out" },
        { id: "edges", label: "Edges \u2192 In" },
        { id: "random", label: "Random" }
    ];

    // ========== GENERAL HELPERS ==========

    function errorText(error) {
        if (!error) return "Unknown error.";
        try {
            if (error.description) return String(error.description);
        } catch (descriptionError) {}
        return String(error);
    }

    function withUndoGroup(name, callback) {
        app.beginUndoGroup(name);
        try {
            return callback();
        } finally {
            app.endUndoGroup();
        }
    }

    function arrayIndexOf(array, value) {
        for (var i = 0; i < array.length; i++) {
            if (array[i] === value) return i;
        }
        return -1;
    }

    function copyArray(array) {
        var result = [];
        for (var i = 0; i < array.length; i++) result.push(array[i]);
        return result;
    }

    function numberLiteral(value) {
        if (Math.abs(value) < 0.0000001) value = 0;
        return String(Math.round(value * 1000000) / 1000000);
    }

    function escapeExpressionString(value) {
        return String(value)
            .replace(/\\/g, "\\\\")
            .replace(/\"/g, "\\\"")
            .replace(/\r/g, "\\r")
            .replace(/\n/g, "\\n");
    }

    function layerCountText(count) {
        return count + " layer" + (count === 1 ? "" : "s");
    }

    function propertyDef(id) {
        for (var i = 0; i < PROPERTY_DEFS.length; i++) {
            if (PROPERTY_DEFS[i].id === id) return PROPERTY_DEFS[i];
        }
        return null;
    }

    function selectedPropertyIds(checkboxes) {
        var ids = [];
        for (var i = 0; i < checkboxes.length; i++) {
            if (checkboxes[i].value) ids.push(PROPERTY_DEFS[i].id);
        }
        return ids;
    }

    function orderIndex(id) {
        for (var i = 0; i < ORDER_DEFS.length; i++) {
            if (ORDER_DEFS[i].id === id) return i;
        }
        return 0;
    }

    function validateOrderId(id) {
        for (var i = 0; i < ORDER_DEFS.length; i++) {
            if (ORDER_DEFS[i].id === id) return;
        }
        throw new Error("Choose a valid Cascade order.");
    }

    function normalizedPropertyIds(ids) {
        var result = [];
        for (var i = 0; i < PROPERTY_DEFS.length; i++) {
            if (arrayIndexOf(ids, PROPERTY_DEFS[i].id) !== -1) {
                result.push(PROPERTY_DEFS[i].id);
            }
        }
        return result;
    }

    function validatePropertyIds(ids) {
        for (var i = 0; i < ids.length; i++) {
            if (!propertyDef(ids[i])) throw new Error("Unknown Cascade property: " + ids[i] + ".");
        }
    }

    // ========== OWNERSHIP METADATA ==========

    function splitCommentLines(comment) {
        return String(comment || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
    }

    function stripRigLine(comment) {
        var lines = splitCommentLines(comment);
        var kept = [];
        for (var i = 0; i < lines.length; i++) {
            if (lines[i].indexOf(RIG_LINE_PREFIX) !== 0) kept.push(lines[i]);
        }
        return kept.join("\n");
    }

    function parseRigLine(comment) {
        var lines = splitCommentLines(comment);
        var line = "";
        for (var i = 0; i < lines.length; i++) {
            if (lines[i].indexOf(RIG_LINE_PREFIX) === 0) {
                line = lines[i];
                break;
            }
        }
        if (line === "") return null;
        var data = {};
        var parts = line.substring(RIG_LINE_PREFIX.length).split(";");
        for (i = 0; i < parts.length; i++) {
            var equal = parts[i].indexOf("=");
            if (equal > 0) data[parts[i].substring(0, equal)] = parts[i].substring(equal + 1);
        }
        if (!data.id || !data.role) return null;
        return data;
    }

    function buildRigLine(data) {
        var line = RIG_LINE_PREFIX + "id=" + data.id + ";role=" + data.role + ";";
        if (data.loop !== undefined) line += "loop=" + (data.loop ? "1" : "0") + ";";
        if (data.order !== undefined) line += "order=" + data.order + ";";
        if (data.step !== undefined) line += "step=" + data.step + ";";
        if (data.maxStep !== undefined) line += "maxStep=" + data.maxStep + ";";
        if (data.linkName) line += "link=" + data.linkName + ";";
        if (data.props) line += "props=" + data.props.join(",") + ";";
        return line;
    }

    function writeRigData(layer, data) {
        var userComment = stripRigLine(layer.comment);
        var line = buildRigLine(data);
        layer.comment = userComment === "" ? line : userComment + "\n" + line;
    }

    function clearRigData(layer) {
        layer.comment = stripRigLine(layer.comment);
    }

    function expressionFirstLine(expression) {
        var newline = String(expression || "").indexOf("\n");
        return newline === -1 ? String(expression || "") : String(expression || "").substring(0, newline);
    }

    function expressionIsOurs(property) {
        try {
            var expression = String(property.expression || "");
            return expression.indexOf(EXPRESSION_TAG + ":") === 0;
        } catch (error) {
            return false;
        }
    }

    function expressionInstanceId(expression) {
        var first = expressionFirstLine(expression);
        var prefix = EXPRESSION_TAG + ":";
        if (first.indexOf(prefix) !== 0) return "";
        var rest = first.substring(prefix.length);
        var colon = rest.indexOf(":");
        return colon === -1 ? "" : rest.substring(0, colon);
    }

    function expressionKind(expression) {
        var first = expressionFirstLine(expression);
        var prefix = EXPRESSION_TAG + ":";
        if (first.indexOf(prefix) !== 0) return "";
        var rest = first.substring(prefix.length);
        var colon = rest.indexOf(":");
        return colon === -1 ? "" : rest.substring(colon + 1);
    }

    function expressionOwnedBy(expression, instanceId, kind) {
        if (expressionInstanceId(expression) !== instanceId) return false;
        return !kind || expressionKind(expression) === kind;
    }

    function instanceExists(comp, id) {
        for (var i = 1; i <= comp.numLayers; i++) {
            var data = parseRigLine(comp.layer(i).comment);
            if (data && data.id === id) return true;
        }
        return false;
    }

    function newInstanceId(comp) {
        var id;
        do {
            instanceCounter++;
            id = "cascade_" + new Date().getTime() + "_" + instanceCounter;
        } while (instanceExists(comp, id));
        return id;
    }

    // ========== PROPERTY AND EFFECT HELPERS ==========

    function transformGroup(layer) {
        try { return layer.property("ADBE Transform Group"); } catch (error) { return null; }
    }

    function targetDescriptor(layer, kind) {
        var transform = transformGroup(layer);
        if (!transform) return null;
        var property = null;
        try {
            if (kind === "y") {
                property = transform.property("ADBE Position");
                if (property && property.isSeparationLeader && property.dimensionsSeparated) {
                    property = property.getSeparationFollower(1);
                    return property ? { property: property, outputKind: "yScalar" } : null;
                }
                return property ? { property: property, outputKind: "yVector" } : null;
            }
            if (kind === "scale") property = transform.property("ADBE Scale");
            else if (kind === "rotation") property = transform.property("ADBE Rotate Z");
            else if (kind === "opacity") property = transform.property("ADBE Opacity");
        } catch (error) {
            return null;
        }
        return property ? { property: property, outputKind: kind } : null;
    }

    function effectsGroup(layer) {
        try { return layer.property("ADBE Effect Parade"); } catch (error) { return null; }
    }

    function effectMatches(effect, matchName) {
        try { return effect && effect.matchName === matchName; } catch (error) { return false; }
    }

    function findEffect(layer, name, matchName) {
        var effects = effectsGroup(layer);
        if (!effects) return null;
        for (var i = 1; i <= effects.numProperties; i++) {
            var effect = effects.property(i);
            if (effect.name === name && (!matchName || effectMatches(effect, matchName))) return effect;
        }
        return null;
    }

    function effectMatchCount(layer, name, matchName) {
        var effects = effectsGroup(layer);
        if (!effects || !name) return 0;
        var count = 0;
        for (var i = 1; i <= effects.numProperties; i++) {
            var effect = effects.property(i);
            if (effect.name === name &&
                    (!matchName || effectMatches(effect, matchName))) {
                count++;
            }
        }
        return count;
    }

    function findUniqueEffect(layer, name, matchName) {
        if (effectMatchCount(layer, name, matchName) !== 1) return null;
        return findEffect(layer, name, matchName);
    }

    function uniqueEffectName(layer, baseName) {
        var name = baseName;
        var suffix = 2;
        while (findEffect(layer, name, null)) {
            name = baseName + " " + suffix;
            suffix++;
        }
        return name;
    }

    function countLayersNamed(comp, name) {
        var count = 0;
        for (var i = 1; i <= comp.numLayers; i++) {
            if (comp.layer(i).name === name) count++;
        }
        return count;
    }

    function uniqueControlName(comp) {
        var name = CONTROL_NAME;
        var suffix = 2;
        while (countLayersNamed(comp, name) > 0) {
            name = CONTROL_NAME + " " + suffix;
            suffix++;
        }
        return name;
    }

    function addNamedEffect(layer, matchName, name) {
        var effects = effectsGroup(layer);
        if (!effects || !effects.canAddProperty(matchName)) {
            throw new Error("Cascade controls cannot be added to " + layer.name + ".");
        }
        var existing = findEffect(layer, name, null);
        if (existing) {
            if (!effectMatches(existing, matchName)) {
                throw new Error(name + " has been replaced with an incompatible control.");
            }
            return existing;
        }
        var effect = effects.addProperty(matchName);
        effect.name = name;
        return findEffect(layer, name, matchName);
    }

    function setAndValidateExpression(property, expression) {
        property.expression = expression;
        property.expressionEnabled = true;
        if (property.expressionError !== "") throw new Error(property.expressionError);
    }

    function removeEffect(effect) {
        try { if (effect) effect.remove(); } catch (error) {}
    }

    function propertyTreeHasUserAnimation(group) {
        if (!group) return false;
        var count = 0;
        try { count = group.numProperties; } catch (countError) { return false; }
        for (var i = 1; i <= count; i++) {
            var property = null;
            try { property = group.property(i); } catch (propertyError) {}
            if (!property) continue;
            try {
                if (property.canSetExpression && property.expression) return true;
            } catch (expressionError) {}
            try { if (property.numKeys > 0) return true; } catch (keyError) {}
            if (propertyTreeHasUserAnimation(property)) return true;
        }
        return false;
    }

    function isGeneratedControllerEffect(effect) {
        if (!effect) return false;
        if (effect.name === ANIMATION_NAME) {
            return effectMatches(effect, "ADBE Slider Control");
        }
        if (effect.name === DELAY_NAME) {
            return effectMatches(effect, "ADBE Slider Control");
        }
        for (var i = 0; i < PROPERTY_DEFS.length; i++) {
            if (effect.name === PROPERTY_DEFS[i].effectName) {
                return effectMatches(effect, PROPERTY_DEFS[i].effectMatchName);
            }
        }
        return false;
    }

    function generatedEffectHasUserAnimation(effect) {
        if (!effect || !isGeneratedControllerEffect(effect)) return false;
        var property = null;
        try { property = effect.property(1); } catch (propertyError) {}
        if (!property) return false;
        try {
            if (property.canSetExpression && property.expression) return true;
        } catch (expressionError) {}
        try {
            if (effect.name !== ANIMATION_NAME && property.numKeys > 0) {
                return true;
            }
            if (effect.name === ANIMATION_NAME && property.numKeys > 2) {
                return true;
            }
        } catch (keyError) {}
        return false;
    }

    function controllerHasUserContent(controller) {
        if (!controller) return false;
        if (stripRigLine(controller.comment).replace(/^\s+|\s+$/g, "") !== "") {
            return true;
        }
        try {
            var markers = controller.property("ADBE Marker");
            if (markers && markers.numKeys > 0) return true;
        } catch (markerError) {}
        try {
            var vectors = controller.property("ADBE Root Vectors Group");
            if (vectors && vectors.numProperties > 0) return true;
        } catch (vectorError) {}
        try {
            var masks = controller.property("ADBE Mask Parade");
            if (masks && masks.numProperties > 0) return true;
        } catch (maskError) {}
        var effects = effectsGroup(controller);
        var seenNames = {};
        if (effects) {
            for (var effectIndex = 1;
                    effectIndex <= effects.numProperties;
                    effectIndex++) {
                var effect = effects.property(effectIndex);
                if (!isGeneratedControllerEffect(effect) ||
                        seenNames[effect.name]) {
                    return true;
                }
                if (generatedEffectHasUserAnimation(effect)) return true;
                seenNames[effect.name] = true;
            }
        }
        return propertyTreeHasUserAnimation(transformGroup(controller));
    }

    function copyValue(value) {
        if (!(value instanceof Array)) return value;
        var result = [];
        for (var i = 0; i < value.length; i++) result.push(value[i]);
        return result;
    }

    // ========== EXPRESSION GENERATION ==========

    function expressionOutput(outputKind) {
        if (outputKind === "yScalar") return "base - amount * motion;";
        if (outputKind === "yVector") {
            return "[base[0], base[1] - amount * motion];";
        }
        if (outputKind === "scale") {
            return "[base[0] * (1 + amount * motion / 100), base[1] * (1 + amount * motion / 100)];";
        }
        if (outputKind === "rotation") return "base + amount * motion;";
        if (outputKind === "opacity") return "Math.max(0, Math.min(100, base + amount * motion));";
        return "base;";
    }

    function buildExpression(config) {
        var link = escapeExpressionString(config.linkName);
        var amountName = escapeExpressionString(config.amountName);
        var tag = EXPRESSION_TAG + ":" + config.instanceId + ":" + config.kind;
        return tag + "\n" +
            "var base = value;\n" +
            "var controller = null;\n" +
            "try { controller = effect(\"" + link + "\")(1); } catch (linkError) {}\n" +
            "if (controller == null) base;\n" +
            "else {\n" +
            "  try {\n" +
            "    var animation = controller.effect(\"" + ANIMATION_NAME + "\")(1);\n" +
            "    if (animation.numKeys < 2) base;\n" +
            "    else {\n" +
            "      var firstKey = animation.key(1);\n" +
            "      var lastKey = animation.key(animation.numKeys);\n" +
            "      var firstTime = firstKey.time;\n" +
            "      var lastTime = lastKey.time;\n" +
            "      var duration = Math.max(thisComp.frameDuration, lastTime - firstTime);\n" +
            "      var firstValue = firstKey.value;\n" +
            "      var lastValue = lastKey.value;\n" +
            "      var valueSpan = lastValue - firstValue;\n" +
            "      if (Math.abs(valueSpan) < 0.000001) base;\n" +
            "      else {\n" +
            "        var delayFrames = Math.max(0, controller.effect(\"" + DELAY_NAME + "\")(1).value);\n" +
            "        var delay = delayFrames * thisComp.frameDuration;\n" +
            "        var localTime = time - " + numberLiteral(config.step) + " * delay;\n" +
            "        var sampleTime = localTime;\n" +
            "        if (" + (config.loop ? "true" : "false") + ") {\n" +
            "          if (time < firstTime + " + numberLiteral(config.step) + " * delay) sampleTime = firstTime;\n" +
            "          else {\n" +
            "            var cycle = Math.max(duration, (" + numberLiteral(config.maxStep) + " + 1) * delay);\n" +
            "            var phase = (localTime - firstTime) % cycle;\n" +
            "            if (phase < 0) phase += cycle;\n" +
            "            sampleTime = firstTime + Math.min(phase, duration);\n" +
            "          }\n" +
            "        } else {\n" +
            "          sampleTime = Math.max(firstTime, Math.min(lastTime, localTime));\n" +
            "        }\n" +
            "        var progress = (animation.valueAtTime(sampleTime) - firstValue) / valueSpan;\n" +
            "        var motion = " + (config.loop ? "Math.sin(progress * Math.PI)" : "1 - progress") + ";\n" +
            "        var amount = controller.effect(\"" + amountName + "\")(1).value;\n" +
            "        " + expressionOutput(config.outputKind) + "\n" +
            "      }\n" +
            "    }\n" +
            "  } catch (cascadeError) { base; }\n" +
            "}";
    }

    // ========== ORDERING ==========

    function finitePoint(point) {
        return point && point.length >= 2 && isFinite(point[0]) && isFinite(point[1]);
    }

    function layerPositionPoint(layer, compTime) {
        try {
            var position = transformGroup(layer).property("ADBE Position");
            if (position.isSeparationLeader && position.dimensionsSeparated) {
                return [
                    position.getSeparationFollower(0).valueAtTime(compTime, false),
                    position.getSeparationFollower(1).valueAtTime(compTime, false)
                ];
            }
            var value = position.valueAtTime(compTime, false);
            return [value[0], value[1]];
        } catch (error) {
            return [0, 0];
        }
    }

    function layerVisualCenter(comp, layer) {
        var compTime = comp.time;
        var localPoint = null;
        try {
            var includeExtents = layer.matchName === "ADBE Vector Layer";
            var rect = layer.sourceRectAtTime(compTime, includeExtents);
            if (rect && isFinite(rect.left) && isFinite(rect.top) &&
                    isFinite(rect.width) && isFinite(rect.height)) {
                localPoint = [rect.left + rect.width / 2, rect.top + rect.height / 2];
            }
        } catch (rectError) {}
        if (!localPoint) {
            try {
                var anchor = transformGroup(layer).property("ADBE Anchor Point").valueAtTime(compTime, false);
                localPoint = [anchor[0], anchor[1]];
            } catch (anchorError) {
                localPoint = [0, 0];
            }
        }
        try {
            var compPoint = layer.sourcePointToComp(localPoint);
            if (finitePoint(compPoint)) return [compPoint[0], compPoint[1]];
        } catch (compPointError) {}
        return layerPositionPoint(layer, compTime);
    }

    function pointEntryIndex(entry) {
        try { return entry.layer.index; } catch (error) { return 0; }
    }

    function pointBoundsCenter(entries) {
        if (entries.length === 0) return [0, 0];
        var minimumX = entries[0].x;
        var maximumX = entries[0].x;
        var minimumY = entries[0].y;
        var maximumY = entries[0].y;
        for (var i = 1; i < entries.length; i++) {
            minimumX = Math.min(minimumX, entries[i].x);
            maximumX = Math.max(maximumX, entries[i].x);
            minimumY = Math.min(minimumY, entries[i].y);
            maximumY = Math.max(maximumY, entries[i].y);
        }
        return [(minimumX + maximumX) / 2, (minimumY + maximumY) / 2];
    }

    function pointDistanceSquared(entry, center) {
        var x = entry.x - center[0];
        var y = entry.y - center[1];
        return x * x + y * y;
    }

    function pointTieBreak(first, second) {
        var difference = first.x - second.x;
        if (Math.abs(difference) > 0.0001) return difference;
        difference = first.y - second.y;
        if (Math.abs(difference) > 0.0001) return difference;
        return pointEntryIndex(first) - pointEntryIndex(second);
    }

    function sortPointEntries(entries, orderId) {
        var sorted = copyArray(entries);
        var center = pointBoundsCenter(sorted);
        sorted.sort(function (first, second) {
            if (orderId === "random") {
                return pointEntryIndex(first) - pointEntryIndex(second);
            }
            if (orderId === "center" || orderId === "edges") {
                var distanceDifference = pointDistanceSquared(first, center) -
                    pointDistanceSquared(second, center);
                if (orderId === "edges") distanceDifference = -distanceDifference;
                if (Math.abs(distanceDifference) > 0.0001) return distanceDifference;
                return pointTieBreak(first, second);
            }
            var xDifference = first.x - second.x;
            if (orderId === "right") xDifference = -xDifference;
            if (Math.abs(xDifference) > 0.0001) return xDifference;
            return pointTieBreak(first, second);
        });
        return sorted;
    }

    function sortLayers(comp, layers, orderId) {
        var entries = [];
        for (var i = 0; i < layers.length; i++) {
            var point = orderId === "random" ? [0, 0] :
                layerVisualCenter(comp, layers[i]);
            entries.push({ layer: layers[i], x: point[0], y: point[1] });
        }
        var sortedEntries = sortPointEntries(entries, orderId);
        var sortedLayers = [];
        for (i = 0; i < sortedEntries.length; i++) sortedLayers.push(sortedEntries[i].layer);
        return sortedLayers;
    }

    function stepIndexes(count, orderId) {
        var steps = [];
        var i;
        for (i = 0; i < count; i++) steps.push(i);
        if (orderId === "random" && steps.length > 1) {
            for (i = steps.length - 1; i > 0; i--) {
                var randomIndex = Math.floor(Math.random() * (i + 1));
                var temporary = steps[i];
                steps[i] = steps[randomIndex];
                steps[randomIndex] = temporary;
            }
        }
        return steps;
    }

    function orderPlan(comp, layers, orderId, preservedSteps) {
        var sorted = sortLayers(comp, layers, orderId);
        var steps;
        if (orderId === "random" && preservedSteps) {
            steps = [];
            var complete = true;
            var seenSteps = {};
            for (var p = 0; p < sorted.length; p++) {
                var data = parseRigLine(sorted[p].comment);
                var preserved = preservedSteps[String(sorted[p].index)];
                if (!data || preserved === undefined || isNaN(preserved) || preserved < 0 ||
                        preserved >= sorted.length || seenSteps[String(preserved)]) {
                    complete = false;
                    break;
                }
                steps.push(preserved);
                seenSteps[String(preserved)] = true;
            }
            if (!complete) steps = stepIndexes(sorted.length, orderId);
        } else {
            steps = stepIndexes(sorted.length, orderId);
        }
        var maxStep = 0;
        for (var i = 0; i < steps.length; i++) maxStep = Math.max(maxStep, steps[i]);
        return { layers: sorted, steps: steps, maxStep: maxStep };
    }

    // ========== RIG DISCOVERY ==========

    function layerExpressionInstanceId(layer) {
        for (var i = 0; i < PROPERTY_DEFS.length; i++) {
            var descriptor = targetDescriptor(layer, PROPERTY_DEFS[i].id);
            if (descriptor) {
                var id = expressionInstanceId(descriptor.property.expression);
                if (id) return id;
            }
        }
        return "";
    }

    function layerRigId(layer) {
        var data = parseRigLine(layer ? layer.comment : "");
        if (data && data.id) return data.id;
        return layerExpressionInstanceId(layer);
    }

    function findControllers(comp, instanceId) {
        var controllers = [];
        for (var i = 1; i <= comp.numLayers; i++) {
            var data = parseRigLine(comp.layer(i).comment);
            if (data && data.id === instanceId &&
                    data.role === "controller") {
                controllers.push(comp.layer(i));
            }
        }
        return controllers;
    }

    function findController(comp, instanceId) {
        var controllers = findControllers(comp, instanceId);
        return controllers.length === 1 ? controllers[0] : null;
    }

    function findRigMembers(comp, instanceId) {
        var members = [];
        for (var i = 1; i <= comp.numLayers; i++) {
            var layer = comp.layer(i);
            var data = parseRigLine(layer.comment);
            if ((data && data.id === instanceId && data.role === "target") ||
                    layerExpressionInstanceId(layer) === instanceId) {
                members.push(layer);
            }
        }
        return members;
    }

    function selectionContext(comp) {
        if (!comp || !(comp instanceof CompItem)) return { mode: "none", count: 0 };
        var selected = comp.selectedLayers;
        var ids = [];
        var unrigged = 0;
        var has3D = false;
        for (var i = 0; i < selected.length; i++) {
            if (selected[i].threeDLayer) has3D = true;
            var id = layerRigId(selected[i]);
            if (id) {
                if (arrayIndexOf(ids, id) === -1) ids.push(id);
            } else {
                unrigged++;
            }
        }
        if (ids.length > 1 || (ids.length === 1 && unrigged > 0)) {
            return { mode: "mixed", count: selected.length };
        }
        if (ids.length === 1) {
            return { mode: "rig", count: selected.length, instanceId: ids[0] };
        }
        return { mode: "new", count: selected.length, has3D: has3D };
    }

    function contextSignature(comp, context) {
        var text = comp && comp instanceof CompItem ? String(comp.id) : "none";
        text += "|" + context.mode + "|" + (context.instanceId || "") + "|";
        if (comp && comp instanceof CompItem) {
            var selected = comp.selectedLayers;
            for (var i = 0; i < selected.length; i++) {
                text += selected[i].index + ":" + (selected[i].threeDLayer ? "3" : "2") + ",";
            }
            if (context.mode === "rig") {
                text += "|c" + findControllers(comp, context.instanceId).length;
                var members = findRigMembers(comp, context.instanceId);
                text += "|m" + members.length + ":";
                for (i = 0; i < members.length; i++) {
                    text += members[i].index + (members[i].threeDLayer ? "3" : "2") + ",";
                }
            }
        }
        return text;
    }

    // ========== CONTROLLER AND LINK CREATION ==========

    function applyDefaultEase(property) {
        try {
            var ease = new KeyframeEase(0, 66.666);
            property.setTemporalEaseAtKey(1, [ease], [ease]);
            property.setTemporalEaseAtKey(2, [ease], [ease]);
        } catch (error) {}
    }

    function createController(comp, instanceId, propertyIds, loop, orderId) {
        var controller = null;
        try {
            controller = comp.layers.addShape();
            controller.name = uniqueControlName(comp);
            controller.guideLayer = true;
            controller.label = 14;
            var animation = addNamedEffect(
                controller,
                "ADBE Slider Control",
                ANIMATION_NAME
            );
            var animationProperty = animation.property(1);
            animationProperty.setValueAtTime(comp.time, 0);
            animationProperty.setValueAtTime(
                comp.time + DEFAULT_DURATION,
                100
            );
            applyDefaultEase(animationProperty);
            addNamedEffect(
                controller,
                "ADBE Slider Control",
                DELAY_NAME
            ).property(1).setValue(DEFAULT_DELAY_FRAMES);
            validateOrderId(orderId);
            validatePropertyIds(propertyIds);
            for (var i = 0; i < PROPERTY_DEFS.length; i++) {
                var definition = PROPERTY_DEFS[i];
                if (arrayIndexOf(propertyIds, definition.id) === -1) continue;
                addNamedEffect(
                    controller,
                    definition.effectMatchName,
                    definition.effectName
                ).property(1).setValue(definition.defaultAmount);
            }
            writeRigData(controller, {
                id: instanceId,
                role: "controller",
                loop: loop,
                order: orderId,
                props: propertyIds
            });
            return controller;
        } catch (error) {
            try { if (controller) controller.remove(); }
            catch (removeError) {}
            throw error;
        }
    }

    function ensureControllerEffects(controller, propertyIds, startTime, addedNames) {
        var animation = findEffect(controller, ANIMATION_NAME, "ADBE Slider Control");
        if (!animation) {
            animation = addNamedEffect(controller, "ADBE Slider Control", ANIMATION_NAME);
            animation.property(1).setValueAtTime(startTime, 0);
            animation.property(1).setValueAtTime(startTime + DEFAULT_DURATION, 100);
            applyDefaultEase(animation.property(1));
            addedNames.push(ANIMATION_NAME);
        }
        if (!findEffect(controller, DELAY_NAME, "ADBE Slider Control")) {
            addNamedEffect(controller, "ADBE Slider Control", DELAY_NAME)
                .property(1).setValue(DEFAULT_DELAY_FRAMES);
            addedNames.push(DELAY_NAME);
        }
        for (var i = 0; i < PROPERTY_DEFS.length; i++) {
            var definition = PROPERTY_DEFS[i];
            if (arrayIndexOf(propertyIds, definition.id) === -1) continue;
            if (!findEffect(controller, definition.effectName, definition.effectMatchName)) {
                addNamedEffect(controller, definition.effectMatchName, definition.effectName)
                    .property(1).setValue(definition.defaultAmount);
                addedNames.push(definition.effectName);
            }
        }
    }

    function orderControllerEffects(controller, propertyIds) {
        var names = [ANIMATION_NAME, DELAY_NAME];
        for (var i = 0; i < PROPERTY_DEFS.length; i++) {
            if (arrayIndexOf(propertyIds, PROPERTY_DEFS[i].id) !== -1) {
                names.push(PROPERTY_DEFS[i].effectName);
            }
        }
        for (i = 0; i < names.length; i++) {
            var effect = findUniqueEffect(controller, names[i], null);
            if (!effect) throw new Error("Cascade Controls is incomplete.");
            if (effect.propertyIndex !== i + 1) effect.moveTo(i + 1);
        }
    }

    function controllerEffectSnapshot(controller) {
        var snapshot = [];
        var effects = effectsGroup(controller);
        if (!effects) return snapshot;
        for (var i = 1; i <= effects.numProperties; i++) {
            snapshot.push(effects.property(i));
        }
        return snapshot;
    }

    function restoreControllerEffectOrder(snapshot) {
        for (var i = 0; i < snapshot.length; i++) {
            try {
                if (snapshot[i].propertyIndex !== i + 1) snapshot[i].moveTo(i + 1);
            } catch (error) {}
        }
    }

    function createTargetLink(layer, controller) {
        var name = uniqueEffectName(layer, LINK_NAME);
        var effect = null;
        try {
            effect = addNamedEffect(layer, "ADBE Layer Control", name);
            effect.property(1).setValue(controller.index);
            return name;
        } catch (error) {
            removeEffect(effect || findEffect(layer, name, "ADBE Layer Control"));
            throw error;
        }
    }

    function targetLink(layer, data) {
        if (!data || !data.link) return null;
        return findEffect(layer, data.link, "ADBE Layer Control");
    }

    function ensureTargetLink(layer, controller, data, addedLinks) {
        var effect = targetLink(layer, data);
        if (effect) {
            var linkProperty = effect.property(1);
            if (linkProperty.numKeys > 0 || linkProperty.expression) {
                throw new Error(layer.name +
                    " has an animated or expression-controlled Cascade Link. Update did not overwrite it.");
            }
            var linkedValue = linkProperty.value;
            var linkedIndex = linkedValue && linkedValue.index ?
                linkedValue.index : Number(linkedValue);
            if (linkedIndex !== controller.index) {
                throw new Error(layer.name +
                    " has a changed Cascade Link. Restore it or Remove the rig before updating.");
            }
            return data.link;
        }
        var name = createTargetLink(layer, controller);
        addedLinks.push({ layer: layer, name: name });
        return name;
    }

    // ========== VALIDATION ==========

    function validatePropertyTarget(layer, propertyId, instanceId) {
        var descriptor = targetDescriptor(layer, propertyId);
        if (!descriptor || !descriptor.property || !descriptor.property.canSetExpression) {
            throw new Error(layer.name + " cannot use Cascade " + propertyDef(propertyId).label + ".");
        }
        var expression = String(descriptor.property.expression || "");
        if (expression !== "" && !expressionOwnedBy(expression, instanceId, propertyId)) {
            throw new Error(
                layer.name + " already has a " + propertyDef(propertyId).label +
                " expression. Cascade did not replace it."
            );
        }
        return descriptor;
    }

    function validateNewLayers(layers, propertyIds) {
        if (!layers || layers.length < 2) throw new Error("Select at least 2 layers.");
        if (propertyIds.length === 0) throw new Error("Choose at least one property to animate.");
        for (var i = 0; i < layers.length; i++) {
            if (layers[i].threeDLayer) throw new Error("3D is unsupported.");
            if (layers[i].locked) throw new Error(layers[i].name + " is locked.");
            var effects = effectsGroup(layers[i]);
            if (!effects || !effects.canAddProperty("ADBE Layer Control")) {
                throw new Error(layers[i].name + " cannot hold Cascade controls.");
            }
            if (layerRigId(layers[i])) throw new Error(layers[i].name + " already belongs to Cascade.");
            for (var p = 0; p < propertyIds.length; p++) validatePropertyTarget(layers[i], propertyIds[p], "");
        }
    }

    function validateUpdateControlIdentity(controller, members, instanceId) {
        var names = [ANIMATION_NAME, DELAY_NAME];
        for (var p = 0; p < PROPERTY_DEFS.length; p++) {
            names.push(PROPERTY_DEFS[p].effectName);
        }
        for (var n = 0; n < names.length; n++) {
            if (effectMatchCount(controller, names[n], null) > 1) {
                throw new Error(
                    "Cascade Controls contains duplicate \"" + names[n] +
                    "\" controls. Rename the extra control before updating."
                );
            }
        }
        for (var i = 0; i < members.length; i++) {
            var data = parseRigLine(members[i].comment);
            var linkName = data && data.link ? data.link :
                linkNameFromOwnedExpression(members[i], instanceId);
            if (linkName && effectMatchCount(
                    members[i],
                    linkName,
                    "ADBE Layer Control"
                ) > 1) {
                throw new Error(
                    members[i].name + " contains duplicate Cascade Link " +
                    "controls. Rename the extra control before updating."
                );
            }
        }
    }

    function validateBakeRig(comp, instanceId) {
        var controllers = findControllers(comp, instanceId);
        var members = findRigMembers(comp, instanceId);
        if (controllers.length !== 1 || members.length < 1) {
            throw new Error("Rig is incomplete.");
        }
        var controller = controllers[0];
        var controllerData = parseRigLine(controller.comment);
        if (!controllerData || controllerData.role !== "controller") {
            throw new Error("Rig is incomplete.");
        }
        validateUpdateControlIdentity(controller, members, instanceId);
        var progress = findUniqueEffect(controller, ANIMATION_NAME, "ADBE Slider Control");
        if (!progress || progress.property(1).numKeys < 2 ||
                !findUniqueEffect(controller, DELAY_NAME, "ADBE Slider Control")) {
            throw new Error("Rig is incomplete.");
        }
        var propertyIds = currentRigPropertyIds(members, instanceId);
        if (propertyIds.length < 1) throw new Error("Rig is incomplete.");
        for (var p = 0; p < propertyIds.length; p++) {
            var definition = propertyDef(propertyIds[p]);
            if (!findUniqueEffect(controller, definition.effectName, definition.effectMatchName)) {
                throw new Error("Rig is incomplete.");
            }
        }
        for (var i = 0; i < members.length; i++) {
            if (members[i].threeDLayer) throw new Error("3D is unsupported.");
            var data = parseRigLine(members[i].comment);
            if (!data || data.id !== instanceId || data.role !== "target" || !data.link) {
                throw new Error("Rig is incomplete.");
            }
            var link = findUniqueEffect(members[i], data.link, "ADBE Layer Control");
            if (!link) throw new Error("Rig is incomplete.");
            var linkProperty = link.property(1);
            if (linkProperty.numKeys > 0 || String(linkProperty.expression || "") !== "") {
                throw new Error("Rig is incomplete.");
            }
            var linkedValue = linkProperty.value;
            var linkedIndex = linkedValue && linkedValue.index ?
                linkedValue.index : Number(linkedValue);
            if (linkedIndex !== controller.index) throw new Error("Rig is incomplete.");
            for (p = 0; p < propertyIds.length; p++) {
                var descriptor = targetDescriptor(members[i], propertyIds[p]);
                if (!descriptor || !expressionOwnedBy(
                        descriptor.property.expression,
                        instanceId,
                        propertyIds[p])) {
                    throw new Error("Rig is incomplete.");
                }
            }
        }
        return { controller: controller, members: members };
    }

    // ========== CREATE AND UPDATE ==========

    function propertySnapshot(layer, propertyId) {
        var descriptor = targetDescriptor(layer, propertyId);
        if (!descriptor) return null;
        return {
            property: descriptor.property,
            expression: String(descriptor.property.expression || ""),
            enabled: descriptor.property.expressionEnabled
        };
    }

    function restorePropertySnapshot(snapshot) {
        if (!snapshot) return;
        try {
            snapshot.property.expression = snapshot.expression;
            if (snapshot.expression !== "") snapshot.property.expressionEnabled = snapshot.enabled;
        } catch (error) {}
    }

    function selectLayers(comp, layers) {
        try {
            for (var i = 1; i <= comp.numLayers; i++) comp.layer(i).selected = false;
            for (i = 0; i < layers.length; i++) layers[i].selected = true;
        } catch (error) {}
    }

    function selectController(controller) {
        try {
            var comp = controller.containingComp;
            selectLayers(comp, [controller]);
            var animation = findEffect(controller, ANIMATION_NAME, "ADBE Slider Control");
            if (animation) animation.property(1).selected = true;
        } catch (error) {}
    }

    function createRig(comp, layers, propertyIds, loop, orderId) {
        validateOrderId(orderId);
        validatePropertyIds(propertyIds);
        propertyIds = normalizedPropertyIds(propertyIds);
        validateNewLayers(layers, propertyIds);
        var instanceId = newInstanceId(comp);
        var plan = orderPlan(comp, layers, orderId, null);
        var snapshots = [];
        var originalComments = [];
        var addedLinks = [];
        var controller = null;
        for (var i = 0; i < layers.length; i++) {
            originalComments.push({ layer: layers[i], comment: String(layers[i].comment || "") });
            for (var p = 0; p < propertyIds.length; p++) snapshots.push(propertySnapshot(layers[i], propertyIds[p]));
        }

        withUndoGroup("Create Cascade", function () {
            try {
                controller = createController(comp, instanceId, propertyIds, loop, orderId);
                for (i = 0; i < plan.layers.length; i++) {
                    var layer = plan.layers[i];
                    var linkName = createTargetLink(layer, controller);
                    addedLinks.push({ layer: layer, name: linkName });
                    for (p = 0; p < propertyIds.length; p++) {
                        var propertyId = propertyIds[p];
                        var descriptor = validatePropertyTarget(layer, propertyId, "");
                        var definition = propertyDef(propertyId);
                        setAndValidateExpression(descriptor.property, buildExpression({
                            instanceId: instanceId,
                            kind: propertyId,
                            outputKind: descriptor.outputKind,
                            linkName: linkName,
                            amountName: definition.effectName,
                            step: plan.steps[i],
                            maxStep: plan.maxStep,
                            loop: loop
                        }));
                    }
                    writeRigData(layer, {
                        id: instanceId,
                        role: "target",
                        step: plan.steps[i],
                        maxStep: plan.maxStep,
                        linkName: linkName,
                        props: propertyIds
                    });
                }
                selectController(controller);
            } catch (error) {
                for (var s = snapshots.length - 1; s >= 0; s--) restorePropertySnapshot(snapshots[s]);
                for (var l = addedLinks.length - 1; l >= 0; l--) {
                    removeEffect(findEffect(addedLinks[l].layer, addedLinks[l].name, "ADBE Layer Control"));
                }
                for (var c = 0; c < originalComments.length; c++) {
                    try { originalComments[c].layer.comment = originalComments[c].comment; } catch (commentError) {}
                }
                try { if (controller) controller.remove(); } catch (controllerError) {}
                throw error;
            }
        });
        return { instanceId: instanceId, controller: controller, count: layers.length };
    }

    function currentRigPropertyIds(members, instanceId) {
        var ids = [];
        for (var p = 0; p < PROPERTY_DEFS.length; p++) {
            var propertyId = PROPERTY_DEFS[p].id;
            for (var i = 0; i < members.length; i++) {
                var descriptor = targetDescriptor(members[i], propertyId);
                if (descriptor && expressionOwnedBy(descriptor.property.expression, instanceId, propertyId)) {
                    ids.push(propertyId);
                    break;
                }
            }
        }
        return ids;
    }

    function updateRig(comp, instanceId, propertyIds, loop, orderId) {
        validateOrderId(orderId);
        validatePropertyIds(propertyIds);
        propertyIds = normalizedPropertyIds(propertyIds);
        var controllerCopies = findControllers(comp, instanceId);
        if (controllerCopies.length > 1) {
            throw new Error(
                "This Cascade rig has duplicate Controls layers. " +
                "Use Remove to detach the ambiguous copies safely."
            );
        }
        var controller = controllerCopies.length === 1 ?
            controllerCopies[0] : null;
        var members = findRigMembers(comp, instanceId);
        if (!controller) throw new Error("Cascade Controls is missing. Use Remove to clean up this damaged rig.");
        if (members.length < 2) throw new Error("This Cascade rig has fewer than 2 managed layers.");
        if (propertyIds.length === 0) throw new Error("Choose at least one property to animate.");
        validateUpdateControlIdentity(controller, members, instanceId);

        var oldPropertyIds = currentRigPropertyIds(members, instanceId);
        var snapshots = [];
        var originalComments = [];
        var addedLinks = [];
        var addedControls = [];
        var controllerComment = String(controller.comment || "");
        var controllerEffectsBefore = controllerEffectSnapshot(controller);
        var i;
        var p;
        for (i = 0; i < members.length; i++) {
            if (members[i].threeDLayer) throw new Error("3D is unsupported.");
            if (members[i].locked) throw new Error(members[i].name + " is locked.");
            originalComments.push({ layer: members[i], comment: String(members[i].comment || "") });
            for (p = 0; p < PROPERTY_DEFS.length; p++) snapshots.push(propertySnapshot(members[i], PROPERTY_DEFS[p].id));
            for (p = 0; p < propertyIds.length; p++) validatePropertyTarget(members[i], propertyIds[p], instanceId);
        }
        var preservedSteps = null;
        var controllerData = parseRigLine(controller.comment);
        if (orderId === "random" && controllerData && controllerData.order === "random") {
            preservedSteps = {};
            for (i = 0; i < members.length; i++) {
                var memberData = parseRigLine(members[i].comment);
                if (memberData) preservedSteps[String(members[i].index)] = Number(memberData.step);
            }
        }
        var plan = orderPlan(comp, members, orderId, preservedSteps);

        withUndoGroup("Update Cascade", function () {
            var controllerWasLocked = controller.locked;
            try {
                if (controllerWasLocked) controller.locked = false;
                ensureControllerEffects(controller, propertyIds, comp.time, addedControls);
                for (i = 0; i < plan.layers.length; i++) {
                    var layer = plan.layers[i];
                    var data = parseRigLine(layer.comment) || { id: instanceId, role: "target" };
                    var linkName = ensureTargetLink(layer, controller, data, addedLinks);
                    for (p = 0; p < PROPERTY_DEFS.length; p++) {
                        var propertyId = PROPERTY_DEFS[p].id;
                        var descriptor = targetDescriptor(layer, propertyId);
                        if (!descriptor) continue;
                        if (arrayIndexOf(propertyIds, propertyId) !== -1) {
                            var definition = propertyDef(propertyId);
                            setAndValidateExpression(descriptor.property, buildExpression({
                                instanceId: instanceId,
                                kind: propertyId,
                                outputKind: descriptor.outputKind,
                                linkName: linkName,
                                amountName: definition.effectName,
                                step: plan.steps[i],
                                maxStep: plan.maxStep,
                                loop: loop
                            }));
                        } else if (expressionOwnedBy(descriptor.property.expression, instanceId, propertyId)) {
                            descriptor.property.expression = "";
                        }
                    }
                    writeRigData(layer, {
                        id: instanceId,
                        role: "target",
                        step: plan.steps[i],
                        maxStep: plan.maxStep,
                        linkName: linkName,
                        props: propertyIds
                    });
                }
                writeRigData(controller, {
                    id: instanceId,
                    role: "controller",
                    loop: loop,
                    order: orderId,
                    props: propertyIds
                });
                orderControllerEffects(controller, propertyIds);
                for (p = 0; p < oldPropertyIds.length; p++) {
                    if (arrayIndexOf(propertyIds, oldPropertyIds[p]) === -1) {
                        var oldDefinition = propertyDef(oldPropertyIds[p]);
                        removeEffect(findEffect(controller, oldDefinition.effectName, oldDefinition.effectMatchName));
                    }
                }
                selectController(controller);
            } catch (error) {
                for (var s = snapshots.length - 1; s >= 0; s--) restorePropertySnapshot(snapshots[s]);
                for (var c = 0; c < originalComments.length; c++) {
                    try { originalComments[c].layer.comment = originalComments[c].comment; } catch (commentError) {}
                }
                try { controller.comment = controllerComment; } catch (controllerCommentError) {}
                for (var a = 0; a < addedLinks.length; a++) {
                    removeEffect(findEffect(addedLinks[a].layer, addedLinks[a].name, "ADBE Layer Control"));
                }
                for (a = 0; a < addedControls.length; a++) removeEffect(findEffect(controller, addedControls[a], null));
                restoreControllerEffectOrder(controllerEffectsBefore);
                throw error;
            } finally {
                try { controller.locked = controllerWasLocked; } catch (lockError) {}
            }
        });
        return { controller: controller, count: members.length };
    }

    // ========== REMOVE ==========

    function linkNameFromOwnedExpression(layer, instanceId) {
        for (var p = 0; p < PROPERTY_DEFS.length; p++) {
            var descriptor = targetDescriptor(layer, PROPERTY_DEFS[p].id);
            if (!descriptor || !expressionOwnedBy(
                    descriptor.property.expression,
                    instanceId,
                    PROPERTY_DEFS[p].id)) continue;
            var expression = String(descriptor.property.expression || "");
            var token = "effect(\"";
            var start = expression.indexOf(token);
            if (start === -1) continue;
            start += token.length;
            var end = expression.indexOf("\")", start);
            if (end > start) return expression.substring(start, end);
        }
        return "";
    }

    function removeOwnedLink(layer, data, fallbackName, controller) {
        var name = data && data.link ? data.link : fallbackName;
        if (!name) return 0;
        var matchCount = effectMatchCount(
            layer,
            name,
            "ADBE Layer Control"
        );
        if (matchCount === 0) return 0;
        if (matchCount !== 1 || !controller) return 1;
        var effect = findUniqueEffect(layer, name, "ADBE Layer Control");
        if (!effect) return 1;
        var property = effect.property(1);
        if (property.numKeys > 0 || String(property.expression || "") !== "") {
            return 1;
        }
        var linkedValue = property.value;
        var linkedIndex = linkedValue && linkedValue.index ?
            linkedValue.index : Number(linkedValue);
        if (linkedIndex !== controller.index) return 1;
        try {
            effect.remove();
            return 0;
        } catch (removeError) {}
        return 1;
    }

    function clearOwnedExpressions(layer, instanceId) {
        var removed = 0;
        for (var p = 0; p < PROPERTY_DEFS.length; p++) {
            var descriptor = targetDescriptor(layer, PROPERTY_DEFS[p].id);
            if (descriptor && expressionOwnedBy(descriptor.property.expression, instanceId, PROPERTY_DEFS[p].id)) {
                descriptor.property.expression = "";
                removed++;
            }
        }
        return removed;
    }

    function removeRig(comp, instanceId) {
        var controllers = findControllers(comp, instanceId);
        var controller = controllers.length === 1 ? controllers[0] : null;
        var members = findRigMembers(comp, instanceId);
        var removed = 0;
        var linksKept = 0;
        for (var i = 0; i < members.length; i++) {
            var wasLocked = members[i].locked;
            try {
                if (wasLocked) members[i].locked = false;
                var data = parseRigLine(members[i].comment);
                var fallbackLinkName = linkNameFromOwnedExpression(members[i], instanceId);
                removed += clearOwnedExpressions(members[i], instanceId);
                linksKept += removeOwnedLink(
                    members[i],
                    data,
                    fallbackLinkName,
                    controller
                );
                clearRigData(members[i]);
            } finally {
                try { if (wasLocked) members[i].locked = true; } catch (lockError) {}
            }
        }
        var controlsKept = 0;
        for (var controllerIndex = 0;
                controllerIndex < controllers.length;
                controllerIndex++) {
            var currentController = controllers[controllerIndex];
            var controllerLocked = currentController.locked;
            var keptThisController = false;
            try {
                if (controllerLocked) currentController.locked = false;
                if (controllers.length > 1 ||
                        controllerHasUserContent(currentController)) {
                    clearRigData(currentController);
                    controlsKept++;
                    keptThisController = true;
                } else {
                    currentController.remove();
                }
            } catch (controllerError) {
                try {
                    clearRigData(currentController);
                    controlsKept++;
                    keptThisController = true;
                } catch (detachError) {}
            } finally {
                if (keptThisController) {
                    try { currentController.locked = controllerLocked; }
                    catch (lockError) {}
                }
            }
        }
        if (members.length > 0) selectLayers(comp, members);
        return {
            layers: members.length,
            expressions: removed,
            members: members,
            controlsKept: controlsKept,
            linksKept: linksKept
        };
    }

    // ========== SMART BAKE ==========

    function valueDistance(first, second) {
        if (first instanceof Array) {
            if (!(second instanceof Array) || first.length !== second.length) return 1000000000;
            var sum = 0;
            for (var i = 0; i < first.length; i++) {
                var difference = first[i] - second[i];
                sum += difference * difference;
            }
            return Math.sqrt(sum);
        }
        return Math.abs(first - second);
    }

    function interpolateValue(first, second, amount) {
        if (!(first instanceof Array)) return first + (second - first) * amount;
        var value = [];
        for (var i = 0; i < first.length; i++) value.push(first[i] + (second[i] - first[i]) * amount);
        return value;
    }

    function reducedSampleIndexes(times, values, tolerance) {
        if (values.length <= 1) return [0];
        var isStatic = true;
        for (var i = 1; i < values.length; i++) {
            if (valueDistance(values[0], values[i]) > tolerance) {
                isStatic = false;
                break;
            }
        }
        if (isStatic) return [0];
        var keep = [];
        for (i = 0; i < values.length; i++) keep.push(false);
        keep[0] = true;
        keep[values.length - 1] = true;
        var stack = [[0, values.length - 1]];
        while (stack.length > 0) {
            var range = stack.pop();
            var start = range[0];
            var end = range[1];
            var duration = times[end] - times[start];
            var largestError = -1;
            var largestIndex = -1;
            for (var sample = start + 1; sample < end; sample++) {
                var fraction = duration <= 0 ? 0 : (times[sample] - times[start]) / duration;
                var expected = interpolateValue(values[start], values[end], fraction);
                var error = valueDistance(values[sample], expected);
                if (error > largestError) {
                    largestError = error;
                    largestIndex = sample;
                }
            }
            if (largestIndex >= 0 && largestError > tolerance) {
                keep[largestIndex] = true;
                stack.push([start, largestIndex]);
                stack.push([largestIndex, end]);
            }
        }
        var indexes = [];
        for (i = 0; i < keep.length; i++) if (keep[i]) indexes.push(i);
        return indexes;
    }

    function propertyHasKeyInRange(property, start, end) {
        for (var i = 1; i <= property.numKeys; i++) {
            var time = property.keyTime(i);
            if (time >= start - 0.0001 && time <= end + 0.0001) return true;
        }
        return false;
    }

    function workAreaTimes(comp) {
        var start = comp.workAreaStart;
        var end = start + comp.workAreaDuration;
        var times = [];
        var frame = comp.frameDuration;
        if (!(frame > 0)) frame = 1 / 30;
        var count = Math.max(1, Math.floor((end - start) / frame + 0.0001));
        if (count + 1 > MAX_BAKE_SAMPLES) {
            throw new Error("The work area is too long to keep safely. Shorten it and try again.");
        }
        for (var i = 0; i <= count; i++) times.push(start + i * frame);
        if (times[times.length - 1] < end - 0.0001) times.push(end);
        return times;
    }

    function bakeCandidate(property, kind, times) {
        if (propertyHasKeyInRange(property, times[0], times[times.length - 1])) {
            throw new Error(propertyDef(kind).label + " has original keys inside the work area.");
        }
        var values = [];
        for (var i = 0; i < times.length; i++) values.push(copyValue(property.valueAtTime(times[i], false)));
        return {
            property: property,
            kind: kind,
            times: times,
            values: values,
            tolerance: propertyDef(kind).tolerance,
            expression: String(property.expression || ""),
            expressionEnabled: property.expressionEnabled,
            originalValue: copyValue(property.valueAtTime(times[0], true)),
            originalKeyCount: property.numKeys
        };
    }

    function removeKeysInRange(property, start, end) {
        for (var i = property.numKeys; i >= 1; i--) {
            var time = property.keyTime(i);
            if (time >= start - 0.0001 && time <= end + 0.0001) property.removeKey(i);
        }
    }

    function keyIndexAtTime(property, time) {
        if (property.numKeys < 1) return 0;
        var index = property.nearestKeyIndex(time);
        return Math.abs(property.keyTime(index) - time) <= 0.0001 ? index : 0;
    }

    function configureLinearKeys(property, times, values) {
        for (var i = 0; i < times.length; i++) {
            var index = keyIndexAtTime(property, times[i]);
            if (!index) continue;
            property.setInterpolationTypeAtKey(
                index,
                KeyframeInterpolationType.LINEAR,
                KeyframeInterpolationType.LINEAR
            );
            if (property.isSpatial && values[i] instanceof Array) {
                var incoming = [];
                var outgoing = [];
                for (var d = 0; d < values[i].length; d++) {
                    incoming.push(i > 0 ? (values[i - 1][d] - values[i][d]) / 3 : 0);
                    outgoing.push(i < values.length - 1 ? (values[i + 1][d] - values[i][d]) / 3 : 0);
                }
                try {
                    property.setSpatialContinuousAtKey(index, false);
                    property.setSpatialAutoBezierAtKey(index, false);
                    property.setSpatialTangentsAtKey(index, incoming, outgoing);
                } catch (spatialError) {}
            }
        }
    }

    function selectedSamples(plan, indexes) {
        var times = [];
        var values = [];
        for (var i = 0; i < indexes.length; i++) {
            times.push(plan.times[indexes[i]]);
            values.push(plan.values[indexes[i]]);
        }
        return { times: times, values: values };
    }

    function writeBakeCandidate(plan, indexes) {
        var property = plan.property;
        property.expression = "";
        if (indexes.length === 1 && plan.originalKeyCount === 0) {
            property.setValue(plan.values[indexes[0]]);
            return 0;
        }
        if (indexes.length === 1) indexes = [0, plan.times.length - 1];
        var samples = selectedSamples(plan, indexes);
        property.setValuesAtTimes(samples.times, samples.values);
        configureLinearKeys(property, samples.times, samples.values);
        return samples.times.length;
    }

    function bakedValuesMatch(plan) {
        for (var i = 0; i < plan.times.length; i++) {
            if (valueDistance(plan.property.valueAtTime(plan.times[i], false), plan.values[i]) >
                    plan.tolerance + 0.05) return false;
        }
        return true;
    }

    function restoreBakeCandidate(plan) {
        removeKeysInRange(plan.property, plan.times[0], plan.times[plan.times.length - 1]);
        if (plan.originalKeyCount === 0) {
            try { plan.property.setValue(plan.originalValue); } catch (valueError) {}
        }
        plan.property.expression = plan.expression;
        plan.property.expressionEnabled = plan.expressionEnabled;
    }

    function bakePlansForRig(comp, instanceId, times) {
        validateBakeRig(comp, instanceId);
        var members = findRigMembers(comp, instanceId);
        var plans = [];
        for (var i = 0; i < members.length; i++) {
            for (var p = 0; p < PROPERTY_DEFS.length; p++) {
                var descriptor = targetDescriptor(members[i], PROPERTY_DEFS[p].id);
                if (descriptor && expressionOwnedBy(
                        descriptor.property.expression,
                        instanceId,
                        PROPERTY_DEFS[p].id)) {
                    plans.push(bakeCandidate(descriptor.property, PROPERTY_DEFS[p].id, times));
                }
            }
        }
        if (plans.length === 0) throw new Error("No live Cascade properties were found.");
        return plans;
    }

    function bakePlans(plans) {
        var applied = [];
        var keys = 0;
        try {
            for (var i = 0; i < plans.length; i++) {
                var plan = plans[i];
                var indexes = reducedSampleIndexes(plan.times, plan.values, plan.tolerance);
                applied.push(plan);
                var written = writeBakeCandidate(plan, indexes);
                keys += written;
                if (!bakedValuesMatch(plan)) {
                    removeKeysInRange(plan.property, plan.times[0], plan.times[plan.times.length - 1]);
                    if (plan.originalKeyCount === 0) plan.property.setValue(plan.originalValue);
                    var dense = [];
                    for (var d = 0; d < plan.times.length; d++) dense.push(d);
                    keys += writeBakeCandidate(plan, dense) - written;
                    if (!bakedValuesMatch(plan)) throw new Error("After Effects could not reproduce the motion safely.");
                }
            }
        } catch (error) {
            for (var r = applied.length - 1; r >= 0; r--) restoreBakeCandidate(applied[r]);
            throw error;
        }
        return keys;
    }

    function withLayersUnlocked(layers, callback) {
        var states = [];
        for (var i = 0; i < layers.length; i++) {
            states.push({ layer: layers[i], locked: layers[i].locked });
            if (layers[i].locked) layers[i].locked = false;
        }
        try {
            return callback();
        } finally {
            for (i = 0; i < states.length; i++) {
                try { states[i].layer.locked = states[i].locked; } catch (lockError) {}
            }
        }
    }

    if (typeof $ !== "undefined" && $.global && $.global.__CASCADE_TEST_MODE__) {
        $.global.__CASCADE_TEST_API__ = {
            createRig: createRig,
            createController: createController,
            updateRig: updateRig,
            removeRig: removeRig,
            findController: findController,
            findRigMembers: findRigMembers,
            layerRigId: layerRigId,
            parseRigLine: parseRigLine,
            currentRigPropertyIds: currentRigPropertyIds,
            targetDescriptor: targetDescriptor,
            findEffect: findEffect,
            selectionContext: selectionContext,
            workAreaTimes: workAreaTimes,
            bakePlansForRig: bakePlansForRig,
            bakePlans: bakePlans,
            withLayersUnlocked: withLayersUnlocked,
            reducedSampleIndexes: reducedSampleIndexes,
            buildExpression: buildExpression,
            controllerHasUserContent: controllerHasUserContent,
            layerVisualCenter: layerVisualCenter,
            sortPointEntries: sortPointEntries,
            stepIndexes: stepIndexes,
            expressionOwnedBy: expressionOwnedBy,
            expressionIsOurs: expressionIsOurs
        };
        return;
    }

    // ========== COMPACT SCRIPTUI ==========

    try {
        var win = thisObj instanceof Panel ?
            thisObj : new Window("palette", PANEL_NAME, undefined, { resizeable: true });
        win.orientation = "column";
        win.alignChildren = ["fill", "top"];
        win.margins = 8;
        win.spacing = 6;

        var propertyGroup = win.add("group");
        propertyGroup.orientation = "column";
        propertyGroup.alignChildren = ["left", "top"];
        propertyGroup.spacing = 3;
        var propertyRows = [propertyGroup.add("group"), propertyGroup.add("group")];
        for (var propertyRowIndex = 0; propertyRowIndex < propertyRows.length; propertyRowIndex++) {
            propertyRows[propertyRowIndex].orientation = "row";
            propertyRows[propertyRowIndex].alignChildren = ["left", "center"];
            propertyRows[propertyRowIndex].spacing = 10;
        }
        var propertyChecks = [];
        for (var propertyIndex = 0; propertyIndex < PROPERTY_DEFS.length; propertyIndex++) {
            var propertyCheck = propertyRows[Math.floor(propertyIndex / 2)].add(
                "checkbox",
                undefined,
                PROPERTY_DEFS[propertyIndex].label
            );
            propertyCheck.value = propertyIndex === 0;
            propertyChecks.push(propertyCheck);
        }
        propertyChecks[0].helpTip = "Moves layers vertically in pixels.";

        var orderRow = win.add("group");
        orderRow.orientation = "row";
        orderRow.alignment = ["fill", "top"];
        orderRow.alignChildren = ["left", "center"];
        orderRow.spacing = 8;
        var orderLabel = orderRow.add("statictext", undefined, "Order");
        var orderLabels = [];
        for (var orderLabelIndex = 0; orderLabelIndex < ORDER_DEFS.length; orderLabelIndex++) {
            orderLabels.push(ORDER_DEFS[orderLabelIndex].label);
        }
        var orderDropdown = orderRow.add("dropdownlist", undefined, orderLabels);
        orderDropdown.alignment = ["left", "center"];
        orderDropdown.preferredSize.width = 150;
        orderDropdown.minimumSize.width = 150;
        orderDropdown.maximumSize.width = 150;
        orderDropdown.selection = 0;
        orderDropdown.helpTip = "How animation moves through the selected layers.";

        var loopCheck = win.add("checkbox", undefined, "Loop");
        loopCheck.value = true;

        var actionButton = win.add("button", undefined, "Create");
        actionButton.alignment = ["fill", "top"];

        var finishRow = win.add("group");
        finishRow.orientation = "row";
        finishRow.alignChildren = ["fill", "center"];
        finishRow.alignment = ["fill", "top"];
        finishRow.spacing = 6;
        var bakeButton = finishRow.add("button", undefined, "Bake");
        var removeButton = finishRow.add("button", undefined, "Remove");
        bakeButton.alignment = ["fill", "center"];
        removeButton.alignment = ["fill", "center"];

        var statusText = win.add("statictext", undefined, "Select 2+ layers.");
        statusText.alignment = ["fill", "top"];
        statusText.preferredSize.height = 18;

        var lastContextSignature = "";

        function setStatus(shortText, detailText) {
            statusText.text = shortText;
            statusText.helpTip = detailText || shortText;
        }

        function applyRigStateToUI(comp, instanceId) {
            var controller = findController(comp, instanceId);
            var members = findRigMembers(comp, instanceId);
            var data = controller ? parseRigLine(controller.comment) : null;
            if (data) {
                loopCheck.value = data.loop !== "0";
                orderDropdown.selection = orderIndex(data.order);
            }
            var ids = currentRigPropertyIds(members, instanceId);
            for (var p = 0; p < propertyChecks.length; p++) {
                propertyChecks[p].value = arrayIndexOf(ids, PROPERTY_DEFS[p].id) !== -1;
            }
        }

        function refreshUI(force, preserveChoices) {
            var comp = app.project ? app.project.activeItem : null;
            var context = selectionContext(comp);
            var signature = contextSignature(comp, context);
            if (!force && signature === lastContextSignature) return;
            lastContextSignature = signature;
            if (context.mode === "rig" && !preserveChoices) {
                applyRigStateToUI(comp, context.instanceId);
            }
            if (context.mode === "none") {
                actionButton.text = "Create";
                actionButton.enabled = false;
                finishRow.visible = false;
                bakeButton.enabled = false;
                removeButton.enabled = false;
                setStatus("Open a comp.", "Open a composition and select 2 or more layers.");
            } else if (context.mode === "mixed") {
                actionButton.text = "Create";
                actionButton.enabled = false;
                finishRow.visible = false;
                bakeButton.enabled = false;
                removeButton.enabled = false;
                setStatus("Select one Cascade.", "Select unrigged layers or one Cascade rig, not a mixture.");
            } else if (context.mode === "rig") {
                actionButton.text = "Update";
                finishRow.visible = true;
                var memberCount = findRigMembers(comp, context.instanceId).length;
                var controller = findController(comp, context.instanceId);
                var has3DMember = false;
                var members = findRigMembers(comp, context.instanceId);
                for (var memberIndex = 0; memberIndex < members.length; memberIndex++) {
                    if (members[memberIndex].threeDLayer) has3DMember = true;
                }
                if (has3DMember) {
                    actionButton.enabled = false;
                    bakeButton.enabled = false;
                    removeButton.enabled = true;
                    setStatus("3D is unsupported.", "Remove the live rig or return every member to 2D.");
                } else if (!controller || memberCount < 2) {
                    actionButton.enabled = false;
                    bakeButton.enabled = false;
                    removeButton.enabled = true;
                    setStatus("Rig is incomplete.", "Only Remove is available for this incomplete rig.");
                } else {
                    actionButton.enabled = selectedPropertyIds(propertyChecks).length > 0;
                    var bakeSafe = true;
                    try { validateBakeRig(comp, context.instanceId); }
                    catch (bakeValidationError) { bakeSafe = false; }
                    bakeButton.enabled = bakeSafe;
                    removeButton.enabled = true;
                    if (bakeSafe) setStatus(layerCountText(memberCount) + ".");
                    else setStatus("Rig is incomplete.", "Update may repair it; Remove remains safe.");
                }
            } else {
                actionButton.text = "Create";
                finishRow.visible = false;
                bakeButton.enabled = false;
                removeButton.enabled = false;
                if (context.has3D) {
                    actionButton.enabled = false;
                    setStatus("3D is unsupported.");
                } else if (context.count >= 2 && selectedPropertyIds(propertyChecks).length === 0) {
                    actionButton.enabled = false;
                    setStatus("Choose a property.");
                } else if (context.count >= 2) {
                    actionButton.enabled = true;
                    setStatus(layerCountText(context.count) + " ready.");
                } else {
                    actionButton.enabled = false;
                    setStatus("Select 2+ layers.", "Select 2 or more layers.");
                }
            }
            try { win.layout.layout(true); } catch (layoutError) {}
        }

        actionButton.onClick = function () {
            try {
                var comp = app.project ? app.project.activeItem : null;
                if (!comp || !(comp instanceof CompItem)) throw new Error("Open a composition first.");
                var context = selectionContext(comp);
                var propertyIds = selectedPropertyIds(propertyChecks);
                var selectedOrderId = ORDER_DEFS[orderDropdown.selection ?
                    orderDropdown.selection.index : 0].id;
                var result;
                var successShort;
                if (context.mode === "rig") {
                    result = updateRig(comp, context.instanceId, propertyIds, loopCheck.value, selectedOrderId);
                    successShort = layerCountText(result.count) + " updated.";
                } else if (context.mode === "new") {
                    result = createRig(comp, comp.selectedLayers, propertyIds, loopCheck.value, selectedOrderId);
                    successShort = layerCountText(result.count) + " created.";
                } else {
                    throw new Error("Select 2 or more unrigged layers, or select one Cascade rig.");
                }
                lastContextSignature = "";
                refreshUI(true);
                setStatus(successShort);
            } catch (error) {
                var actionError = errorText(error);
                if (actionError.indexOf("3D is unsupported") !== -1) setStatus("3D is unsupported.");
                else if (actionError.indexOf("Choose at least one property") !== -1) setStatus("Choose a property.");
                else if (actionError.indexOf("Select at least 2 layers") !== -1) setStatus("Select 2+ layers.");
                else setStatus("Cascade was not changed.", actionError);
            }
        };

        removeButton.onClick = function () {
            try {
                var comp = app.project ? app.project.activeItem : null;
                if (!comp || !(comp instanceof CompItem)) throw new Error("Open a composition first.");
                var context = selectionContext(comp);
                if (context.mode === "rig") {
                    var result;
                    withUndoGroup("Remove Cascade", function () {
                        result = removeRig(comp, context.instanceId);
                    });
                    var successDetail = layerCountText(result.layers) + " removed.";
                    if (result.controlsKept > 0) {
                        successDetail += " Controls was detached to preserve user content.";
                    }
                    if (result.linksKept > 0) {
                        successDetail += " Edited or unverified links remain.";
                    }
                } else {
                    throw new Error("Select one Cascade rig.");
                }
                lastContextSignature = "";
                refreshUI(true);
                setStatus(layerCountText(result.layers) + " removed.", successDetail);
            } catch (error) {
                setStatus("Cascade was not changed.", errorText(error));
            }
        };

        bakeButton.onClick = function () {
            try {
                var comp = app.project ? app.project.activeItem : null;
                if (!comp || !(comp instanceof CompItem)) throw new Error("Open a composition first.");
                var context = selectionContext(comp);
                if (context.mode !== "rig") throw new Error("Select one Cascade rig.");
                var times = workAreaTimes(comp);
                var instanceId = context.instanceId;
                var operationLayers = findRigMembers(comp, instanceId);
                var layerCount = operationLayers.length;
                var plans = bakePlansForRig(comp, instanceId, times);
                if (!confirm("Bake the work area and remove the live rig?")) {
                    setStatus("Bake cancelled.");
                    return;
                }
                var keyCount = 0;
                var bakeCleanup = null;
                withUndoGroup("Bake Cascade", function () {
                    withLayersUnlocked(operationLayers, function () {
                        keyCount = bakePlans(plans);
                        bakeCleanup = removeRig(comp, instanceId);
                    });
                });
                lastContextSignature = "";
                refreshUI(true);
                setStatus(
                    layerCountText(layerCount) + " baked.",
                    keyCount + " keyframes written." +
                        (bakeCleanup && bakeCleanup.controlsKept > 0 ?
                            " Controls was detached to preserve user content." : "") +
                        (bakeCleanup && bakeCleanup.linksKept > 0 ?
                            " Edited or unverified links remain." : "")
                );
            } catch (error) {
                setStatus("Cascade was not changed.", errorText(error));
            }
        };

        for (var propertyHandlerIndex = 0;
                propertyHandlerIndex < propertyChecks.length;
                propertyHandlerIndex++) {
            propertyChecks[propertyHandlerIndex].onClick = function () {
                lastContextSignature = "";
                refreshUI(true, true);
            };
        }

        win.addEventListener("mousedown", function () {
            try { refreshUI(false); } catch (refreshError) {}
        }, true);
        win.onResizing = win.onResize = function () { this.layout.resize(); };
        refreshUI(true);

        if (win instanceof Window) {
            win.minimumSize = [190, 220];
            win.layout.layout(true);
            win.layout.resize();
            win.center();
            win.show();
        } else {
            win.layout.layout(true);
            win.layout.resize();
        }
    } catch (error) {
        alert(errorText(error));
    }
})(this);
