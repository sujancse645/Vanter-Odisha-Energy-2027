"""Makes FAKE data with the same files and columns as statement_3, for testing and the bundled demo.
Nothing here comes from the challenge records."""
import os, sys
import numpy as np, pandas as pd


def make(out, n_insp=14000, n_feed=420, seed=11):
    r = np.random.default_rng(seed)
    circles = ["Circle North", "Circle South", "Circle East", "Circle West", "Circle Central"]
    sec = []
    for ci, c in enumerate(circles):
        for d in range(4):
            for s in range(3):
                for k in range(4):
                    sec.append((c, f"Division {ci*4+d+1:02d}", f"Sub-div {ci*4+d+1:02d}-{s+1}", f"Section {ci*4+d+1:02d}-{s+1}{'ABCD'[k]}"))
    sec = pd.DataFrame(sec, columns=["circle_name", "division", "sub_division", "section"]); S = len(sec)
    mix = np.array([r.dirichlet([9, 2.2, .5]) for _ in range(S)]); val = np.exp(r.normal(9.6, .45, S)); eff = r.gamma(.7, 1, S); eff /= eff.sum()
    ncon = int(n_insp * .93); days = 570
    camp_s = r.choice(S, n_insp // 9, p=eff); camp_d = r.integers(0, days, len(camp_s)); pick = r.integers(0, len(camp_s), n_insp)
    s, day = camp_s[pick], camp_d[pick]; focus = r.integers(0, 3, len(camp_s))[pick]
    kind = np.array([r.choice(3, p=.6 * mix[a] + .4 * np.eye(3)[f]) for a, f in zip(s, focus)])
    irr = np.array(["DT", "DAE", "UUE"])[kind]; u = r.random(n_insp); irr[u < .003] = "FSMTR"; irr[u > .9985] = "NOIRR"
    load = np.round(np.exp(r.normal(.35, .5, n_insp)) * np.array([1, .8, 1.9])[kind], 2)
    amt = np.where(irr == "NOIRR", 0, val[s] * np.array([1, .7, 1.8])[kind] * np.exp(r.normal(0, .6, n_insp))).round()
    dt = pd.Timestamp("2025-04-01") + pd.to_timedelta(day, "D")
    I = pd.DataFrame({"consumer_id": [f"c{x:06d}" for x in r.integers(0, ncon, n_insp)], "inspection_date": dt, "irregularity_found": irr})
    I["prov_net_bill_amount"] = (amt * r.uniform(1, 1.25, n_insp)).round(); I["final_net_bill_amoun"] = amt; I["amount"] = amt.astype("int64")
    I["prov_units_billed"] = (I.prov_net_bill_amount / 9.4).round(); I["final_units_billed"] = (amt / 9.4).round()
    for c in ["prov_units_adjusted", "final_adj_units", "prov_adj_ec", "prov_adj_ed", "prov_adj_fc", "final_adj_ec", "final_adj_ed", "final_adj_fc"]: I[c] = 0.0
    I["total_load_booked"] = load; I["illegal_load_booked"] = (load * r.uniform(.4, 1, n_insp)).round(2)
    I["bill_start_date"] = dt - pd.Timedelta(days=365); I["bill_end_date"] = dt
    I["initial_supply_statu"] = "Active w"; I["post_inspection_supp"] = "NOTDISC"; I["billing_category"] = "DOM"; I["sanctioned_category"] = "DOM"
    I["consumer_type"] = np.where(kind == 0, "Unregistered", "Registered"); I["purpose_of_premises"] = "DH"
    I = pd.concat([I, sec.iloc[s].reset_index(drop=True)], axis=1)
    # feeders
    kinds = [("TOWN", .10, 7.0), ("RURAL", .32, 4.4), ("INDUSTRIAL", .05, 7.8), ("AGRI", .28, 3.0), ("MARKET", .13, 7.4), ("VILLAGE", .36, 4.2)]
    places = ["Asha", "Bela", "Chandra", "Deula", "Gopal", "Hira", "Jhar", "Kusum", "Lanka", "Mango", "Nila", "Palasa", "Rani", "Sapta", "Tala"]
    F = []
    for i in range(n_feed):
        nm, l0, rate = kinds[r.choice(6, p=[.2, .3, .1, .1, .1, .2])]; loss = np.clip(l0 + r.normal(0, .07), .02, .75); lag = r.beta(2, 2); ce = np.clip(r.normal(.95 if l0 < .2 else .86, .06), .4, 1)
        base = np.exp(r.normal(13.0 - 1.1 * (l0 > .2), .5)); n = r.integers(3, 13); st = r.integers(0, 13 - n)
        inp = base * (1 + .22 * np.sin((np.arange(13) + 6) / 12 * 6.283)) * r.normal(1, .05, 13); good = inp * (1 - loss) * r.normal(1, .02, 13)
        b = (1 - lag) * good[1:] + lag * good[:-1]
        b = b + (r.random(12) < .05) * r.uniform(.1, .3, 12) * inp[1:]; a = b * rate * r.normal(1, .03, 12); c = a * np.clip(r.normal(ce, .07, 12), .1, 1.4)
        nm2 = f"11KV {places[r.integers(15)].upper()} {nm} {r.integers(1, 9)}"
        for t in range(st, st + n): F.append((pd.Timestamp("2025-08-01") + pd.DateOffset(months=int(t)), f"**{i:06d}", nm2, inp[t + 1], b[t], a[t], c[t]))
    F = pd.DataFrame(F, columns=["month", "feeder_mask_id", "feeder_name", "input_energy_kwh", "billed_energy_kwh", "amount_billed_inr", "amount_collected_inr"])
    def split(ids): u = r.random(len(ids)); return dict(zip(ids, np.where(u < .7, "train", np.where(u < .85, "val", "test"))))
    for name, df, key, keep in [("enforcement_inspections", I, "consumer_id", ["consumer_id", "inspection_date", "division", "sub_division", "section", "circle_name"]),
                                ("feeder_energy_monthly", F, "feeder_mask_id", ["month", "feeder_mask_id", "feeder_name", "input_energy_kwh"])]:
        m = df[key].map(split(df[key].unique()))
        for sp in ["train", "val", "test"]:
            os.makedirs(f"{out}/{sp}", exist_ok=True); d = df[m == sp].reset_index(drop=True)
            (d[keep] if sp == "test" else d).to_parquet(f"{out}/{sp}/{name}.parquet")


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "synthetic-data"
    make(out, 68145, 1300, 2027)
    open(os.path.join(out, "SYNTHETIC.txt"), "w").write("Every row in this folder is made up by ml/synth.py. train.py marks results from it as synthetic.\n")
    print("made-up data written to", out)
