// Native evaluator for LightGBM dump_model() JSON: numerical and categorical splits, binary / multiclass / regression.
// Checked against Python LightGBM on hidden-test rows (npm run parity).

function goLeft(node, v) {
  const nan = v === null || v === undefined || Number.isNaN(v);
  if (node.decision_type === "==") {
    if (nan || v < 0) return false;
    if (!node._set) node._set = new Set(String(node.threshold).split("||").map(Number));
    return node._set.has(Math.trunc(v));
  }
  let x = v;
  if (node.missing_type === "None" && nan) x = 0;
  const missing = (node.missing_type === "NaN" && nan) || (node.missing_type === "Zero" && (nan || Math.abs(x) <= 1e-35));
  if (missing) return node.default_left;
  if (nan) x = 0;
  return x <= node.threshold;
}

function leaf(node, row) {
  let n = node;
  while (n.leaf_value === undefined) n = goLeft(n, row[n.split_feature]) ? n.left_child : n.right_child;
  return n.leaf_value;
}

export class Booster {
  constructor(dump) {
    this.featureNames = dump.feature_names;
    this.k = dump.num_tree_per_iteration || 1;
    this.objective = String(dump.objective || "");
    this.trees = dump.tree_info.map((t) => t.tree_structure);
  }
  raw(features) {
    const row = this.featureNames.map((f) => features[f]);
    const s = new Array(this.k).fill(0);
    for (let i = 0; i < this.trees.length; i++) s[i % this.k] += leaf(this.trees[i], row);
    return s;
  }
  predict(features) {
    const s = this.raw(features);
    if (this.objective.startsWith("multiclass")) {
      const m = Math.max(...s); const e = s.map((x) => Math.exp(x - m)); const z = e.reduce((a, b) => a + b, 0);
      return e.map((x) => x / z);
    }
    if (this.objective.startsWith("binary")) return 1 / (1 + Math.exp(-s[0]));
    return s[0];
  }
}
