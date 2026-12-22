// Cases live in MongoDB when MONGO_URI is set, otherwise in memory (lost on restart).
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
const schema = new mongoose.Schema({ id: { type: String, unique: true }, area: String, finding: String, load_kw: Number, estimate: Object, inputs: Object, stage: String, served_at: String, collected: Number, kind: String, note: String, history: Array, created_at: String });
class Memory { kind = "memory"; m = new Map(); async connect() {} async list() { return [...this.m.values()].reverse(); } async get(i) { return this.m.get(i) || null; } async put(c) { this.m.set(c.id, c); return c; } }
class Mongo {
  kind = "mongodb"; constructor(u) { this.u = u; }
  async connect() { await mongoose.connect(this.u, { serverSelectionTimeoutMS: 6000 }); this.C = mongoose.models.Case || mongoose.model("Case", schema); }
  async list() { return this.C.find({}, { _id: 0, __v: 0 }).sort({ created_at: -1 }).limit(500).lean(); }
  async get(id) { return this.C.findOne({ id: String(id) }, { _id: 0, __v: 0 }).lean(); }
  async put(c) { return this.C.findOneAndUpdate({ id: c.id }, { $set: c }, { upsert: true, returnDocument: "after", projection: { _id: 0, __v: 0 } }).lean(); }
}
export const createStore = (u) => (u ? new Mongo(u) : new Memory());
export const newId = () => `NID-${randomUUID().slice(0, 8).toUpperCase()}`;
