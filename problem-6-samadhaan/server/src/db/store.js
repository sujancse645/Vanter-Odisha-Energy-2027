// MongoDB (Mongoose) when MONGO_URI is set, otherwise an in-memory store with the same interface.
import mongoose from "mongoose";

const complaintSchema = new mongoose.Schema({
  complaint_id: { type: String, unique: true, index: true }, t: { type: Number, index: true }, received_at: String,
  complaint_date: String, complaint_time: String, source: String, circle_name: String, division_name: { type: String, index: true },
  sub_division_name: String, section_name: String, segment_rural_urban: String, category: String,
  prediction: Object, priority: Number, cluster_id: { type: String, index: true }, status: { type: String, index: true }, live: Boolean, features: Object,
  officer: Object,
}, { timestamps: true });

const rank = (c) => ({ red: 3, amber: 1 }[c.prediction.safety_level] || 0) + c.prediction.p_breach;
const match = (c, f) => {
  if (f.view === "queue" && c.status !== "queue") return false;
  if (f.view === "auto" && c.status !== "auto") return false;
  if (f.view === "safety" && !c.prediction.safety_flag) return false;
  if (f.view === "breach" && !c.prediction.breach_flag) return false;
  if (f.view === "done" && !["accepted", "overridden"].includes(c.status)) return false;
  if (f.division && c.division_name !== f.division) return false;
  if (f.cluster && c.cluster_id !== f.cluster) return false;
  if (f.q && !c.complaint_id.toLowerCase().includes(f.q.toLowerCase())) return false;
  return true;
};

class MemoryStore {
  constructor() { this.kind = "memory"; this.byId = new Map(); this.list = []; }
  async connect() {}
  async insertComplaints(docs) { for (const d of docs) { if (!this.byId.has(d.complaint_id)) { this.byId.set(d.complaint_id, d); this.list.push(d); } } return docs.length; }
  async find(f = {}) {
    const all = this.list.filter((c) => match(c, f));
    all.sort(f.view === "queue" ? (a, b) => rank(b) - rank(a) || b.t - a.t : (a, b) => b.t - a.t);
    const limit = f.limit || 30, page = f.page || 1;
    return { total: all.length, items: all.slice((page - 1) * limit, page * limit) };
  }
  async get(id) { return this.byId.get(id) || null; }
  async update(id, patch) { const c = this.byId.get(id); if (!c) return null; Object.assign(c, patch); return c; }
  async all() { return this.list; }
}

class MongoStore {
  constructor(uri) { this.kind = "mongodb"; this.uri = uri; }
  async connect() {
    await mongoose.connect(this.uri, { serverSelectionTimeoutMS: 5000 });
    this.C = mongoose.models.Complaint || mongoose.model("Complaint", complaintSchema);
  }
  async insertComplaints(docs) {
    if (!docs.length) return 0;
    await this.C.bulkWrite(docs.map((d) => ({ updateOne: { filter: { complaint_id: d.complaint_id }, update: { $setOnInsert: d }, upsert: true } })), { ordered: false });
    return docs.length;
  }
  async find(f = {}) {
    const q = {};
    if (f.view === "queue") q.status = "queue"; if (f.view === "auto") q.status = "auto";
    if (f.view === "safety") q["prediction.safety_flag"] = true; if (f.view === "breach") q["prediction.breach_flag"] = true;
    if (f.view === "done") q.status = { $in: ["accepted", "overridden"] };
    if (f.division) q.division_name = f.division; if (f.cluster) q.cluster_id = f.cluster;
    if (f.q) q.complaint_id = { $regex: f.q.replace(/[^A-Za-z0-9]/g, ""), $options: "i" };
    const sort = f.view === "queue" ? { priority: -1, "prediction.p_breach": -1, t: -1 } : { t: -1 };
    const limit = f.limit || 30, page = f.page || 1;
    const [total, items] = await Promise.all([this.C.countDocuments(q), this.C.find(q).sort(sort).skip((page - 1) * limit).limit(limit).lean()]);
    return { total, items };
  }
  async get(id) { return this.C.findOne({ complaint_id: id }).lean(); }
  async update(id, patch) { return this.C.findOneAndUpdate({ complaint_id: id }, { $set: patch }, { new: true }).lean(); }
  async all() { return this.C.find({}, { features: 0 }).lean(); }
}

export const createStore = (uri = process.env.MONGO_URI) => (uri ? new MongoStore(uri) : new MemoryStore());
