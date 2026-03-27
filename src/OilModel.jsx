import { useState, useMemo } from "react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, AreaChart, Area } from "recharts";

/* ─── CORE MODEL ─────────────────────────────────────────── */
const BASE = { oil: 105, cpi: 3.8, cashRate: 4.10, svr: 5.50, fuelPrice: 2.10, stress: 26.6, arrears: 1.6 };
const CHART_OILS = [55,60,65,70,75,80,85,90,95,100,105,110,115,120,125,130,140,150,160,170,180,200,230];
const SNAP_OILS = [60, 80, 105, 120, 150, 180, 230];
const SNAP_LABELS = { 60:"Iran Peace", 80:"Ease", 105:"Now ★", 120:"Elevated", 150:"Severe Shock", 180:"Crisis", 230:"Catastrophic" };

function calc(oil) {
  const oilDelta = ((oil - BASE.oil) / BASE.oil) * 100;
  const cpiDelta = (oilDelta / 10) * 0.275; // RBA: 0.25-0.3pp per 10% oil chg
  const cpi = Math.max(0.8, BASE.cpi + cpiDelta);

  let extraQ = 0; // extra rate hike quanta (each = 25bps)
  if      (cpi > 7.0) extraQ = 13;
  else if (cpi > 6.0) extraQ = 8;
  else if (cpi > 5.5) extraQ = 6;
  else if (cpi > 5.0) extraQ = 5;
  else if (cpi > 4.5) extraQ = 3;
  else if (cpi > 4.0) extraQ = 2;
  else if (cpi < 3.0) extraQ = -4;
  else if (cpi < 2.5) extraQ = -8;

  const cashRate  = Math.max(1.50, Math.round((BASE.cashRate + extraQ * 0.25) * 100) / 100);
  const svr       = Math.round((cashRate + 1.40) * 100) / 100;
  const fuelPrice = Math.max(1.15, Math.round((BASE.fuelPrice + (oil - BASE.oil) / 10 * 0.11) * 100) / 100);
  const monthlyFuel = Math.round(240 * fuelPrice); // avg 240L/month

  // P&I delta on $800K loan, 25yr
  const n = 300, L = 800000;
  const bmr = BASE.svr / 100 / 12;
  const smr = svr / 100 / 12;
  const baseP = L * bmr * Math.pow(1+bmr,n) / (Math.pow(1+bmr,n) - 1);
  const scenP = L * smr * Math.pow(1+smr,n) / (Math.pow(1+smr,n) - 1);
  const mortDelta = Math.round(scenP - baseP);

  const rateDelta = (cashRate - BASE.cashRate) / 0.25;
  const stress   = Math.min(75, Math.max(9, Math.round((BASE.stress + rateDelta * 2.3) * 10) / 10));
  const arrears  = Math.min(7,  Math.max(0.6, Math.round((BASE.arrears + rateDelta * 0.10) * 100) / 100));

  // Borrowing capacity – dual income $250K gross; 30% debt service; APRA assessment rate = max(svr+3%, 6.5%)
  const assessRate = Math.max(svr + 3.0, 6.5) / 100 / 12;
  const annualService = 250000 * 0.30 / 12;
  const borrowCap = Math.round(annualService * (Math.pow(1+assessRate,360)-1) / (assessRate * Math.pow(1+assessRate,360)));

  // Property segments
  const props = [
    { seg:"Entry",    range:"< $800K",       base:720000,  sens:0.008 },
    { seg:"Mid",      range:"$800K–$1.5M",   base:1155000, sens:0.012 },
    { seg:"Premium",  range:"$1.5M–$3M",     base:2100000, sens:0.018 },
    { seg:"Luxury",   range:"$3M+",          base:4200000, sens:0.025 },
  ].map(p => {
    const pct = -rateDelta * p.sens;
    return { ...p, pct: Math.round(pct * 1000) / 1000, value: Math.round(p.base * (1 + pct)) };
  });

  const risk = oil >= 230 ? "CRITICAL" : oil >= 180 ? "HIGH" : oil >= 150 ? "ELEVATED" : oil >= 115 ? "MODERATE" : oil >= 90 ? "CONTAINED" : "BENIGN";
  return { oil, cpi: +cpi.toFixed(2), cashRate, svr, fuelPrice, monthlyFuel, mortDelta, stress, arrears, borrowCap, props, risk };
}

/* ─── STYLE HELPERS ──────────────────────────────────────── */
const RISK_COL  = { BENIGN:"#10B981", CONTAINED:"#34D399", MODERATE:"#F59E0B", ELEVATED:"#FB923C", HIGH:"#EF4444", CRITICAL:"#FCA5A5" };
const RISK_BG   = { BENIGN:"#052e16", CONTAINED:"#064e3b", MODERATE:"#451a03", ELEVATED:"#431407", HIGH:"#450a0a", CRITICAL:"#7f1d1d" };
const MONO = { fontFamily:"'JetBrains Mono',monospace" };
const fmtK = n => n >= 1000000 ? `$${(n/1000000).toFixed(2)}M` : `$${Math.round(n/1000)}K`;
const fmtM = n => n >= 1000000 ? `$${(n/1000000).toFixed(1)}M` : `$${(n/1000).toFixed(0)}K`;

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background:"#1E293B", border:"1px solid #334155", borderRadius:6, padding:"10px 14px" }}>
      <div style={{ ...MONO, fontSize:11, color:"#94A3B8", marginBottom:6 }}>${label}/bbl</div>
      {payload.map(p => (
        <div key={p.dataKey} style={{ ...MONO, fontSize:11, color:p.color }}>
          {p.name}: {typeof p.value==="number" ? p.value.toFixed(2) : p.value}
        </div>
      ))}
    </div>
  );
};

/* ─── COMPONENTS ─────────────────────────────────────────── */
function KPI({ label, val, sub, delta, lowerIsBetter }) {
  const d = delta ?? 0;
  const isGood = lowerIsBetter ? d <= 0 : d >= 0;
  const dc = d === 0 ? "#64748B" : isGood ? "#10B981" : "#EF4444";
  return (
    <div style={{ background:"#0F172A", border:"1px solid #1E293B", borderRadius:8, padding:"16px 18px" }}>
      <div style={{ fontSize:10, color:"#475569", letterSpacing:"0.1em", marginBottom:8 }}>{label}</div>
      <div style={{ ...MONO, fontSize:26, fontWeight:700, color:"#F1F5F9", lineHeight:1.1 }}>{val}</div>
      {sub && <div style={{ fontSize:11, color:"#475569", marginTop:4 }}>{sub}</div>}
      {d !== 0 && <div style={{ ...MONO, fontSize:11, color:dc, marginTop:6 }}>{d>0?"▲":"▼"} {Math.abs(d).toFixed(2)} vs current</div>}
    </div>
  );
}

/* ─── MAIN COMPONENT ─────────────────────────────────────── */
export default function OilModel() {
  const [oil, setOil] = useState(105);
  const [tab, setTab] = useState("overview");
  const s    = useMemo(() => calc(oil), [oil]);
  const base = useMemo(() => calc(105), []);
  const cd   = useMemo(() => CHART_OILS.map(p => { const r = calc(p); return { oil:p, cpi:r.cpi, cashRate:r.cashRate, svr:r.svr, stress:r.stress, arrears:r.arrears, fuel:r.fuelPrice, borrow:Math.round(r.borrowCap/1000) }; }), []);
  const propCd = useMemo(() => CHART_OILS.map(p => { const r=calc(p); const o={oil:p}; r.props.forEach(x=>o[x.seg]=+(x.pct*100).toFixed(2)); return o; }), []);
  const scenRows = SNAP_OILS.map(p => ({ ...calc(p), label:SNAP_LABELS[p] }));
  const rp = { c: RISK_COL[s.risk], bg: RISK_BG[s.risk] };
  const TABS = [["overview","OVERVIEW"],["rates","RATES & INFLATION"],["property","PROPERTY"],["households","HOUSEHOLDS"],["scenarios","SCENARIO TABLE"]];

  return (
    <div style={{ fontFamily:"'Sora',sans-serif", background:"#070C18", minHeight:"100vh", color:"#E2E8F0" }}>
      <link href="https://fonts.googleapis.com/css2?family=Sora:wght@300;400;600;700&family=JetBrains+Mono:wght@400;700&display=swap" rel="stylesheet" />

      {/* ── HEADER ── */}
      <div style={{ background:"linear-gradient(160deg,#0C1829 0%,#0D1B2E 100%)", borderBottom:"1px solid #1A2640", padding:"20px 28px 18px" }}>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:18 }}>
          <div style={{ display:"flex", gap:12, alignItems:"center" }}>
            <div style={{ width:4, height:36, background:"#F59E0B", borderRadius:2 }} />
            <div>
              <h1 style={{ margin:0, fontSize:17, fontWeight:700, color:"#F59E0B", letterSpacing:"0.1em" }}>AUSTRALIA — OIL PRICE ECONOMIC IMPACT MODEL</h1>
              <div style={{ fontSize:11, color:"#3D5478", marginTop:2 }}>Inflation · RBA Rates · Property Values · Mortgage Stress · Default Rates · March 2026</div>
            </div>
          </div>
          <div style={{ display:"flex", gap:14, alignItems:"center" }}>
            <div style={{ textAlign:"right" }}>
              <div style={{ fontSize:10, color:"#3D5478", letterSpacing:"0.1em" }}>BRENT CRUDE</div>
              <div style={{ ...MONO, fontSize:30, color:"#F59E0B", fontWeight:700 }}>${oil}</div>
              <div style={{ fontSize:10, color:"#3D5478" }}>USD / BBL</div>
            </div>
            <div style={{ background:rp.bg, border:`1px solid ${rp.c}`, borderRadius:8, padding:"10px 16px", textAlign:"center", minWidth:96 }}>
              <div style={{ fontSize:9, color:"#64748B", letterSpacing:"0.12em", marginBottom:3 }}>RISK LEVEL</div>
              <div style={{ ...MONO, fontSize:14, fontWeight:700, color:rp.c }}>{s.risk}</div>
            </div>
          </div>
        </div>

        {/* SLIDER */}
        <div style={{ fontSize:11, color:"#F59E0B", ...MONO, textAlign:"center", marginBottom:6 }}>
          {SNAP_LABELS[SNAP_OILS.find(p=>Math.abs(p-oil)<=5)] ?? "Custom Scenario"} · Brent: ${oil}/bbl
        </div>
        <input type="range" min={50} max={250} value={oil} step={5} onChange={e=>setOil(+e.target.value)}
          style={{ width:"100%", cursor:"pointer", accentColor:"#F59E0B" }} />
        <div style={{ display:"flex", justifyContent:"space-between", marginTop:8 }}>
          {SNAP_OILS.map(p => (
            <button key={p} onClick={()=>setOil(p)} style={{
              background: oil===p ? "rgba(245,158,11,.15)":"none",
              border:`1px solid ${oil===p?"#F59E0B":"#1A2640"}`,
              borderRadius:4, cursor:"pointer", padding:"4px 10px", transition:"all .15s"
            }}>
              <div style={{ fontSize:11, color:oil===p?"#F59E0B":"#3D5478", ...MONO }}>${p}</div>
              <div style={{ fontSize:9, color:oil===p?"#F59E0B":"#283548" }}>{SNAP_LABELS[p]}</div>
            </button>
          ))}
        </div>
      </div>

      {/* ── TABS ── */}
      <div style={{ background:"#0A1220", borderBottom:"1px solid #1A2640", display:"flex", paddingLeft:28, overflowX:"auto" }}>
        {TABS.map(([id,lbl]) => (
          <button key={id} onClick={()=>setTab(id)} style={{
            background:"none", border:"none", cursor:"pointer", padding:"11px 15px", fontSize:10, fontWeight:600,
            letterSpacing:"0.1em", color:tab===id?"#F59E0B":"#3D5478", borderBottom:`2px solid ${tab===id?"#F59E0B":"transparent"}`,
            fontFamily:"'Sora',sans-serif", whiteSpace:"nowrap"
          }}>{lbl}</button>
        ))}
      </div>

      {/* ── CONTENT ── */}
      <div style={{ padding:"22px 28px" }}>

        {/* ════ OVERVIEW ════ */}
        {tab==="overview" && (
          <div>
            <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:12, marginBottom:18 }}>
              <KPI label="CPI INFLATION"          val={`${s.cpi}%`}         sub="RBA target 2–3%"        delta={s.cpi-base.cpi}       lowerIsBetter />
              <KPI label="RBA CASH RATE"          val={`${s.cashRate}%`}    sub="Current: 4.10% Mar 2026" delta={s.cashRate-base.cashRate} lowerIsBetter />
              <KPI label="VARIABLE MORTGAGE SVR"  val={`${s.svr}%`}         sub="Cash rate + 1.40%"       delta={s.svr-base.svr}       lowerIsBetter />
              <KPI label="FUEL PRICE (AUD/L)"     val={`$${s.fuelPrice}`}  sub="$10 oil ≈ 11c/L change"  delta={s.fuelPrice-base.fuelPrice} lowerIsBetter />
            </div>
            <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:16, marginBottom:18 }}>
              <div style={{ background:"#0F172A", border:"1px solid #1A2640", borderRadius:8, padding:16 }}>
                <div style={{ fontSize:10, color:"#475569", letterSpacing:"0.1em", marginBottom:10 }}>CPI · CASH RATE · MORTGAGE SVR vs OIL PRICE</div>
                <ResponsiveContainer width="100%" height={175}>
                  <LineChart data={cd} margin={{ top:4,right:16,left:-22,bottom:4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1A2640" />
                    <XAxis dataKey="oil" tick={{ fontSize:9,fill:"#3D5478",...MONO }} tickFormatter={v=>`$${v}`} />
                    <YAxis tick={{ fontSize:9,fill:"#3D5478",...MONO }} />
                    <Tooltip content={<CustomTooltip />} />
                    <ReferenceLine x={oil} stroke="#F59E0B" strokeDasharray="4 4" strokeWidth={1.5} />
                    <ReferenceLine y={3} stroke="#1E293B" strokeDasharray="2 4" />
                    <Line type="monotone" dataKey="cpi"      stroke="#F59E0B" strokeWidth={2.5} dot={false} name="CPI %" />
                    <Line type="monotone" dataKey="cashRate" stroke="#38BDF8" strokeWidth={2}   dot={false} name="Cash Rate %" />
                    <Line type="monotone" dataKey="svr"      stroke="#A78BFA" strokeWidth={1.5} dot={false} name="SVR %" strokeDasharray="5 3" />
                  </LineChart>
                </ResponsiveContainer>
                <div style={{ display:"flex", gap:14, marginTop:8, flexWrap:"wrap" }}>
                  {[["CPI %","#F59E0B"],["Cash Rate %","#38BDF8"],["Mortgage SVR %","#A78BFA"]].map(([l,c])=>(
                    <div key={l} style={{ display:"flex",alignItems:"center",gap:5,fontSize:10,color:"#475569" }}>
                      <div style={{ width:20,height:2,background:c }} />{l}
                    </div>
                  ))}
                </div>
              </div>
              <div style={{ background:"#0F172A", border:"1px solid #1A2640", borderRadius:8, padding:16 }}>
                <div style={{ fontSize:10, color:"#475569", letterSpacing:"0.1em", marginBottom:10 }}>MORTGAGE STRESS & ARREARS vs OIL PRICE</div>
                <ResponsiveContainer width="100%" height={175}>
                  <LineChart data={cd} margin={{ top:4,right:16,left:-22,bottom:4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1A2640" />
                    <XAxis dataKey="oil" tick={{ fontSize:9,fill:"#3D5478",...MONO }} tickFormatter={v=>`$${v}`} />
                    <YAxis tick={{ fontSize:9,fill:"#3D5478",...MONO }} />
                    <Tooltip content={<CustomTooltip />} />
                    <ReferenceLine x={oil} stroke="#F59E0B" strokeDasharray="4 4" strokeWidth={1.5} />
                    <Line type="monotone" dataKey="stress"  stroke="#EF4444" strokeWidth={2.5} dot={false} name="Stress %" />
                    <Line type="monotone" dataKey="arrears" stroke="#FB923C" strokeWidth={2}   dot={false} name="30d+ Arrears %" />
                  </LineChart>
                </ResponsiveContainer>
                <div style={{ display:"flex", gap:14, marginTop:8 }}>
                  {[["Mortgage Stress %","#EF4444"],["30d+ Arrears %","#FB923C"]].map(([l,c])=>(
                    <div key={l} style={{ display:"flex",alignItems:"center",gap:5,fontSize:10,color:"#475569" }}>
                      <div style={{ width:20,height:2,background:c }} />{l}
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div style={{ background:"#0F172A", border:"1px solid #1A2640", borderRadius:8, padding:16 }}>
              <div style={{ fontSize:10, color:"#475569", letterSpacing:"0.1em", marginBottom:14 }}>PROPERTY VALUE IMPACT BY SEGMENT · vs $105/bbl baseline</div>
              <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:12 }}>
                {s.props.map(p => {
                  const isP = p.pct>=0; const col = isP?"#10B981":"#EF4444";
                  return (
                    <div key={p.seg} style={{ background:"#070C18", border:`1px solid ${isP?"#052e16":"#450a0a"}`, borderRadius:6, padding:12 }}>
                      <div style={{ fontSize:11,color:"#64748B",marginBottom:2 }}>{p.seg}</div>
                      <div style={{ fontSize:10,color:"#2D3D55",marginBottom:8 }}>{p.range}</div>
                      <div style={{ ...MONO,fontSize:20,fontWeight:700,color:"#E2E8F0" }}>{fmtK(p.value)}</div>
                      <div style={{ ...MONO,fontSize:13,color:col,fontWeight:700,marginTop:4 }}>
                        {isP?"▲":"▼"} {Math.abs(p.pct*100).toFixed(1)}%
                      </div>
                      <div style={{ fontSize:10,color:"#334155",marginTop:2 }}>
                        {isP?"+":""}{fmtK(p.value-p.base)} vs base
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ════ RATES & INFLATION ════ */}
        {tab==="rates" && (
          <div>
            <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:16, marginBottom:18 }}>
              {[
                { label:"HEADLINE CPI AT $"+oil+"/bbl", val:s.cpi, unit:"%", base:BASE.cpi, thresholds:[[4.5,"#EF4444"],[3.5,"#F59E0B"]], good:"#10B981",
                  note: s.cpi>5 ? "⚠ CPI materially above target. RBA forced into aggressive tightening. Risk of de-anchoring expectations." :
                        s.cpi>4 ? "⚠ CPI elevated. RBA likely to keep hiking. Stagflation risk rises." :
                        s.cpi>3 ? "⚡ CPI marginally above target band. RBA on hold or limited cuts." :
                        "✅ CPI within target. RBA has room to cut, supporting household budgets and property." },
                { label:"MODELLED CASH RATE AT $"+oil+"/bbl", val:s.cashRate, unit:"%", base:BASE.cashRate, thresholds:[[5,"#EF4444"],[4.1,"#F59E0B"]], good:"#10B981",
                  note: s.cashRate>base.cashRate
                    ? `RBA to hike ${Math.round((s.cashRate-base.cashRate)/0.25)}×25bps → ${s.cashRate}%. SVR reaches ${s.svr}%.`
                    : s.cashRate<base.cashRate
                    ? `RBA to cut ${Math.round((base.cashRate-s.cashRate)/0.25)}×25bps → ${s.cashRate}%. SVR falls to ${s.svr}%.`
                    : "RBA holds at 4.10%. SVR remains ~5.50%." },
              ].map(card => {
                const col = card.thresholds.find(([t])=>card.val>=t)?.[1] ?? card.good;
                return (
                  <div key={card.label} style={{ background:"#0F172A", border:"1px solid #1A2640", borderRadius:8, padding:20 }}>
                    <div style={{ fontSize:10, color:"#475569", letterSpacing:"0.1em", marginBottom:6 }}>{card.label}</div>
                    <div style={{ ...MONO, fontSize:52, fontWeight:700, color:col, lineHeight:1 }}>{card.val}{card.unit}</div>
                    <div style={{ fontSize:11, color:"#475569", marginTop:6 }}>Baseline: {card.base}% | RBA target: 2–3%</div>
                    <div style={{ marginTop:12, padding:10, background:"#070C18", borderRadius:6, fontSize:12, color:"#94A3B8", lineHeight:1.7 }}>
                      {card.note}
                    </div>
                  </div>
                );
              })}
            </div>
            <div style={{ background:"#0F172A", border:"1px solid #1A2640", borderRadius:8, padding:20, marginBottom:16 }}>
              <div style={{ fontSize:10, color:"#475569", letterSpacing:"0.1em", marginBottom:12 }}>ALL RATE & INFLATION METRICS vs OIL PRICE SCENARIO</div>
              <ResponsiveContainer width="100%" height={240}>
                <LineChart data={cd} margin={{ top:4,right:24,left:-12,bottom:4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1A2640" />
                  <XAxis dataKey="oil" tick={{ fontSize:9,fill:"#3D5478",...MONO }} tickFormatter={v=>`$${v}`} label={{ value:"Brent Crude USD/bbl",position:"insideBottom",dy:12,fontSize:9,fill:"#3D5478" }} />
                  <YAxis tick={{ fontSize:9,fill:"#3D5478",...MONO }} />
                  <Tooltip content={<CustomTooltip />} />
                  <ReferenceLine y={3} stroke="#1A2640" strokeDasharray="2 5" label={{ value:"3% RBA target",fill:"#3D5478",fontSize:8 }} />
                  <ReferenceLine x={oil} stroke="#F59E0B" strokeDasharray="4 4" strokeWidth={2} label={{ value:`$${oil}`,fill:"#F59E0B",fontSize:9 }} />
                  <Line type="monotone" dataKey="cpi"      stroke="#F59E0B" strokeWidth={2.5} dot={false} name="CPI %" />
                  <Line type="monotone" dataKey="cashRate" stroke="#38BDF8" strokeWidth={2}   dot={false} name="Cash Rate %" />
                  <Line type="monotone" dataKey="svr"      stroke="#A78BFA" strokeWidth={2}   dot={false} name="SVR %" strokeDasharray="5 3" />
                  <Line type="monotone" dataKey="fuel"     stroke="#FB923C" strokeWidth={1.5} dot={false} name="Fuel $/L" strokeDasharray="4 2" />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div style={{ background:"#0F172A", border:"1px solid #1A2640", borderRadius:8, padding:16 }}>
              <div style={{ fontSize:10, color:"#475569", letterSpacing:"0.1em", marginBottom:10 }}>MODEL BASIS & DATA SOURCES</div>
              <div style={{ fontSize:12, color:"#475569", lineHeight:1.85 }}>
                <span style={{ color:"#6B8099" }}>Oil → CPI transmission:</span> RBA estimate: sustained 10% oil rise adds 0.25–0.3pp to headline CPI. Fuel has ~3% weighting in CPI basket. Each $10/bbl → ~10–12c/L at bowser. Petrol prices add ~1pp to headline if sustained (AMP Economics, Diana Mousina, Mar 2026).<br />
                <span style={{ color:"#6B8099" }}>RBA policy response:</span> Modelled from RBA guidance and market pricing. Current rate 4.10% (Mar 2026 hike) after 3.6% trough post-2025 cuts. Governor Bullock: "every meeting is live." RBA staff base case requires 2 hikes to return inflation to target even before oil shock (Perpetual, Mar 2026).<br />
                <span style={{ color:"#6B8099" }}>Recession threshold:</span> Sustained oil above $130–150/bbl likely to cause recession. $230–300/bbl required to destroy ~20% of demand (Perpetual, Mar 2026). AUD weakness below $0.65 USD compounds domestic fuel costs structurally.
              </div>
            </div>
          </div>
        )}

        {/* ════ PROPERTY ════ */}
        {tab==="property" && (
          <div>
            <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:16, marginBottom:18 }}>
              <div style={{ background:"#0F172A", border:"1px solid #1A2640", borderRadius:8, padding:18 }}>
                <div style={{ fontSize:10, color:"#475569", letterSpacing:"0.1em", marginBottom:14 }}>PROPERTY SEGMENT IMPACT AT ${oil}/bbl</div>
                {s.props.map(p => {
                  const isP=p.pct>=0; const col=isP?"#10B981":"#EF4444";
                  const barW = Math.min(100, Math.abs(p.pct)*100/0.25);
                  return (
                    <div key={p.seg} style={{ marginBottom:14 }}>
                      <div style={{ display:"flex", justifyContent:"space-between", marginBottom:5 }}>
                        <div>
                          <span style={{ fontSize:13,color:"#E2E8F0",fontWeight:600 }}>{p.seg}</span>
                          <span style={{ fontSize:10,color:"#334155",marginLeft:7 }}>{p.range}</span>
                        </div>
                        <div style={{ ...MONO, fontSize:14, color:col, fontWeight:700 }}>
                          {isP?"+":""}{(p.pct*100).toFixed(1)}%
                        </div>
                      </div>
                      <div style={{ background:"#1A2640", height:8, borderRadius:4, overflow:"hidden" }}>
                        <div style={{ height:"100%", width:`${barW}%`, background:col, borderRadius:4, float:isP?"left":"right" }} />
                      </div>
                      <div style={{ display:"flex", justifyContent:"space-between", marginTop:4 }}>
                        <div style={{ fontSize:10,color:"#3D5478" }}>Base: {fmtK(p.base)}</div>
                        <div style={{ ...MONO,fontSize:11,color:"#94A3B8" }}>→ {fmtK(p.value)}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div style={{ background:"#0F172A", border:"1px solid #1A2640", borderRadius:8, padding:18 }}>
                <div style={{ fontSize:10, color:"#475569", letterSpacing:"0.1em", marginBottom:12 }}>NATIONAL MARKET SNAPSHOT — Cotality Feb 2026</div>
                {[
                  ["National Median Dwelling",    "$922,838",   "+9.9% YoY"],
                  ["Combined Capitals Median",    "$1,014,401", "Houses: $1,155,325"],
                  ["Sydney Median House",         "$1,598,819", "-0.1% from Nov-25 peak"],
                  ["Brisbane Median Dwelling",    "$1,080,538", "+86.1% over 5 years"],
                  ["Perth Median Dwelling",       "~$870,000",  "+90.3% over 5 years ↑↑"],
                  ["Melbourne Median House",      "~$950,000",  "-1.0% from 2022 peak"],
                  ["Lower Quartile (Sydney)",     "~$900,000",  "+0.8% Feb — outperforming"],
                  ["Upper Quartile (Sydney)",     "~$2.5M+",    "-0.9% Feb — underperforming"],
                ].map(([l,v,s2])=>(
                  <div key={l} style={{ borderBottom:"1px solid #1A2640", padding:"9px 0", display:"flex", justifyContent:"space-between", alignItems:"center" }}>
                    <div>
                      <div style={{ fontSize:11,color:"#94A3B8" }}>{l}</div>
                      <div style={{ fontSize:10,color:"#3D5478",marginTop:1 }}>{s2}</div>
                    </div>
                    <div style={{ ...MONO,fontSize:13,color:"#F1F5F9",fontWeight:700 }}>{v}</div>
                  </div>
                ))}
              </div>
            </div>
            <div style={{ background:"#0F172A", border:"1px solid #1A2640", borderRadius:8, padding:18 }}>
              <div style={{ fontSize:10, color:"#475569", letterSpacing:"0.1em", marginBottom:12 }}>PROPERTY VALUE CHANGE BY SEGMENT ACROSS ALL OIL SCENARIOS</div>
              <ResponsiveContainer width="100%" height={210}>
                <LineChart data={propCd} margin={{ top:4,right:24,left:-18,bottom:4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1A2640" />
                  <XAxis dataKey="oil" tick={{ fontSize:9,fill:"#3D5478",...MONO }} tickFormatter={v=>`$${v}`} />
                  <YAxis tick={{ fontSize:9,fill:"#3D5478",...MONO }} tickFormatter={v=>`${v}%`} />
                  <Tooltip content={<CustomTooltip />} />
                  <ReferenceLine y={0} stroke="#334155" strokeWidth={1.5} />
                  <ReferenceLine x={oil} stroke="#F59E0B" strokeDasharray="4 4" strokeWidth={1.5} />
                  <Line type="monotone" dataKey="Entry"   stroke="#10B981" strokeWidth={2}   dot={false} name="Entry %" />
                  <Line type="monotone" dataKey="Mid"     stroke="#38BDF8" strokeWidth={2}   dot={false} name="Mid %" />
                  <Line type="monotone" dataKey="Premium" stroke="#F59E0B" strokeWidth={2}   dot={false} name="Premium %" />
                  <Line type="monotone" dataKey="Luxury"  stroke="#EF4444" strokeWidth={2}   dot={false} name="Luxury %" />
                </LineChart>
              </ResponsiveContainer>
              <div style={{ fontSize:11, color:"#3D5478", marginTop:10, lineHeight:1.75 }}>
                Rate sensitivity per 25bps hike: Entry ~0.8% | Mid ~1.2% | Premium ~1.8% | Luxury ~2.5%. 
                Upper quartile more exposed due to serviceability constraints. Cotality Feb 2026: lower-quartile (+0.8%) vs upper-quartile (-0.9%) divergence already visible in Sydney. 
                Supply floor: national advertised stock 15.8% below 5yr avg (Dec 2025), limiting downside in tight markets.
              </div>
            </div>
          </div>
        )}

        {/* ════ HOUSEHOLDS ════ */}
        {tab==="households" && (
          <div>
            <div style={{ display:"grid", gridTemplateColumns:"repeat(3,1fr)", gap:12, marginBottom:18 }}>
              <KPI label="MONTHLY FUEL COST"         val={`$${s.monthlyFuel}`}
                   sub={`240L × $${s.fuelPrice}/L`}  delta={s.monthlyFuel-base.monthlyFuel} lowerIsBetter />
              <KPI label="MORTGAGE DELTA ($800K LOAN)"
                   val={`${s.mortDelta>0?"+":""}$${Math.abs(s.mortDelta).toLocaleString()}/mo`}
                   sub={`25yr P&I · SVR ${s.svr}% vs ${base.svr}%`} delta={s.mortDelta} lowerIsBetter />
              <KPI label="BORROWING CAPACITY (DUAL $250K)"
                   val={fmtM(s.borrowCap)}
                   sub={`APRA assess: ${Math.max(s.svr+3,6.5).toFixed(1)}% floor; 30% DTI`}
                   delta={s.borrowCap-base.borrowCap} lowerIsBetter={false} />
            </div>
            <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:16, marginBottom:18 }}>
              <div style={{ background:"#0F172A", border:"1px solid #1A2640", borderRadius:8, padding:20 }}>
                <div style={{ fontSize:10, color:"#475569", letterSpacing:"0.1em", marginBottom:6 }}>MORTGAGE STRESS AT ${oil}/bbl</div>
                <div style={{ ...MONO, fontSize:52, fontWeight:700, lineHeight:1, color: s.stress>40?"#EF4444":s.stress>30?"#FB923C":"#F59E0B" }}>{s.stress}%</div>
                <div style={{ fontSize:11, color:"#475569", marginTop:4 }}>Roy Morgan "at risk" of mortgage stress</div>
                <div style={{ marginTop:10, fontSize:12, color:"#475569", lineHeight:1.8 }}>
                  ≈ <span style={{ color:"#94A3B8", ...MONO }}>{(s.stress/100*4.95).toFixed(2)}M</span> mortgage holders at risk<br />
                  Jan 2026 low: 23.9% (1.184M) at cash 3.60%<br />
                  Mar 2026: 26.6% (1.319M) at 4.10% — <em>up from 2025 trough</em><br />
                  Roy Morgan model: +2.3pp per additional 25bps hike<br />
                  <span style={{ color:"#F59E0B" }}>At risk = repayments exceed meaningful % of after-tax income</span>
                </div>
              </div>
              <div style={{ background:"#0F172A", border:"1px solid #1A2640", borderRadius:8, padding:20 }}>
                <div style={{ fontSize:10, color:"#475569", letterSpacing:"0.1em", marginBottom:6 }}>APRA ARREARS (30+ DAYS PAST DUE)</div>
                <div style={{ ...MONO, fontSize:52, fontWeight:700, lineHeight:1, color: s.arrears>3?"#EF4444":s.arrears>2?"#FB923C":s.arrears>1.6?"#F59E0B":"#10B981" }}>{s.arrears}%</div>
                <div style={{ fontSize:11, color:"#475569", marginTop:4 }}>% of housing credit 30+ days in arrears</div>
                <div style={{ marginTop:10, fontSize:12, color:"#475569", lineHeight:1.8 }}>
                  Current APRA data: 1.6% (down from 1.7% peak Jun 2024)<br />
                  High LVR (&gt;80%) 90+ day arrears: <span style={{ color:"#94A3B8", ...MONO }}>1-in-40 (2.5%)</span><br />
                  RBA "double-trigger" default: <em>arrears + negative equity</em><br />
                  Deeply negative equity → 6× more likely to foreclose (RBA 2020)<br />
                  <span style={{ color:"#F59E0B" }}>Housing credit = ~⅔ of all Australian bank lending (RBA)</span>
                </div>
              </div>
            </div>
            <div style={{ background:"#0F172A", border:"1px solid #1A2640", borderRadius:8, padding:18, marginBottom:16 }}>
              <div style={{ fontSize:10, color:"#475569", letterSpacing:"0.1em", marginBottom:12 }}>MORTGAGE STRESS & ARREARS TRAJECTORY</div>
              <ResponsiveContainer width="100%" height={185}>
                <AreaChart data={cd} margin={{ top:4,right:24,left:-18,bottom:4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1A2640" />
                  <XAxis dataKey="oil" tick={{ fontSize:9,fill:"#3D5478",...MONO }} tickFormatter={v=>`$${v}`} />
                  <YAxis tick={{ fontSize:9,fill:"#3D5478",...MONO }} />
                  <Tooltip content={<CustomTooltip />} />
                  <ReferenceLine x={oil} stroke="#F59E0B" strokeDasharray="4 4" strokeWidth={2} />
                  <ReferenceLine y={30} stroke="#F59E0B" strokeDasharray="3 3" strokeWidth={1} label={{ value:"30%",fill:"#F59E0B",fontSize:8,position:"insideLeft" }} />
                  <Area type="monotone" dataKey="stress"  stroke="#EF4444" fill="rgba(239,68,68,.10)" strokeWidth={2} name="Mortgage Stress %" />
                  <Area type="monotone" dataKey="arrears" stroke="#FB923C" fill="rgba(251,146,60,.08)" strokeWidth={1.5} name="30d+ Arrears %" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <div style={{ background:"#0F172A", border:"1px solid #1A2640", borderRadius:8, padding:16 }}>
              <div style={{ fontSize:10, color:"#475569", letterSpacing:"0.1em", marginBottom:10 }}>COMBINED MONTHLY HOUSEHOLD IMPACT vs CURRENT BASELINE ($105/bbl)</div>
              <div style={{ display:"grid", gridTemplateColumns:"repeat(3,1fr)", gap:12 }}>
                {[
                  { label:"Additional monthly fuel",      val:`$${Math.abs(s.monthlyFuel-base.monthlyFuel)}`, col: s.monthlyFuel>base.monthlyFuel?"#EF4444":"#10B981", sign: s.monthlyFuel>base.monthlyFuel?"+":"-" },
                  { label:"Additional monthly mortgage",  val:`$${Math.abs(s.mortDelta)}`,                   col: s.mortDelta>0?"#EF4444":"#10B981", sign: s.mortDelta>0?"+":"-" },
                  { label:"TOTAL monthly additional cost",val:`$${Math.abs(s.mortDelta+s.monthlyFuel-base.monthlyFuel)}`, col: (s.mortDelta+s.monthlyFuel-base.monthlyFuel)>0?"#EF4444":"#10B981", sign: (s.mortDelta+s.monthlyFuel-base.monthlyFuel)>0?"+":"-" },
                ].map(card => (
                  <div key={card.label} style={{ background:"#070C18", borderRadius:6, padding:12 }}>
                    <div style={{ fontSize:11,color:"#475569",marginBottom:4 }}>{card.label}</div>
                    <div style={{ ...MONO,fontSize:22,fontWeight:700,color:card.col }}>{card.sign}{card.val}/mo</div>
                  </div>
                ))}
              </div>
              <div style={{ fontSize:11, color:"#3D5478", marginTop:12 }}>
                AMP Economics (Diana Mousina, Mar 2026): average mortgaged household already paying +$330/month from Feb+Mar 2026 hikes alone, before fuel increases. 
                Borrowing capacity model assumes $250K dual income, 30% gross DTI, APRA assessment rate floor at max(SVR+3%, 6.5%).
              </div>
            </div>
          </div>
        )}

        {/* ════ SCENARIOS TABLE ════ */}
        {tab==="scenarios" && (
          <div>
            <div style={{ background:"#0F172A", border:"1px solid #1A2640", borderRadius:8, overflow:"hidden", marginBottom:18 }}>
              <div style={{ padding:"14px 18px", fontSize:10, color:"#475569", letterSpacing:"0.1em", borderBottom:"1px solid #1A2640" }}>
                FULL SCENARIO COMPARISON — 7 KEY OIL PRICE SCENARIOS · All values modelled from March 2026 baseline
              </div>
              <div style={{ overflowX:"auto" }}>
                <table style={{ width:"100%", borderCollapse:"collapse", fontSize:11 }}>
                  <thead>
                    <tr style={{ background:"#070C18" }}>
                      {["Oil $/bbl","Scenario","CPI %","Cash Rate","Mortgage SVR","Fuel/L","Mo. Fuel","Mortgage Stress","30d Arrears","Borrow Cap","Entry Δ","Mid Δ","Premium Δ","Luxury Δ","Risk"].map(h=>(
                        <th key={h} style={{ padding:"10px 11px", textAlign:"left", color:"#3D5478", fontWeight:600, letterSpacing:"0.06em", fontSize:9, whiteSpace:"nowrap", borderBottom:"1px solid #1A2640" }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {scenRows.map((row,i)=>{
                      const isCur=row.oil===105;
                      const rpc = RISK_COL[row.risk]; const rpb = RISK_BG[row.risk];
                      return (
                        <tr key={row.oil} style={{ borderBottom:"1px solid #0A1220", background:isCur?"rgba(245,158,11,.05)":"transparent" }}>
                          <td style={{ padding:"10px 11px",...MONO,color:"#F59E0B",fontWeight:700 }}>${row.oil}</td>
                          <td style={{ padding:"10px 11px",color:"#94A3B8",fontSize:10,whiteSpace:"nowrap" }}>{row.label}</td>
                          <td style={{ padding:"10px 11px",...MONO,color:row.cpi>4.5?"#EF4444":row.cpi>3.5?"#F59E0B":"#10B981",fontWeight:600 }}>{row.cpi}%</td>
                          <td style={{ padding:"10px 11px",...MONO,color:"#38BDF8" }}>{row.cashRate}%</td>
                          <td style={{ padding:"10px 11px",...MONO,color:"#A78BFA" }}>{row.svr}%</td>
                          <td style={{ padding:"10px 11px",...MONO }}>${row.fuelPrice}</td>
                          <td style={{ padding:"10px 11px",...MONO,color:row.monthlyFuel>560?"#EF4444":"#E2E8F0" }}>${row.monthlyFuel}</td>
                          <td style={{ padding:"10px 11px",...MONO,color:row.stress>40?"#EF4444":row.stress>30?"#FB923C":"#F59E0B",fontWeight:600 }}>{row.stress}%</td>
                          <td style={{ padding:"10px 11px",...MONO,color:row.arrears>2.5?"#EF4444":row.arrears>1.6?"#F59E0B":"#10B981" }}>{row.arrears}%</td>
                          <td style={{ padding:"10px 11px",...MONO,color:"#E2E8F0" }}>{fmtM(row.borrowCap)}</td>
                          {row.props.map(p=>(
                            <td key={p.seg} style={{ padding:"10px 11px",...MONO,color:p.pct>=0?"#10B981":"#EF4444",fontWeight:600,fontSize:10 }}>
                              {p.pct>=0?"+":""}{(p.pct*100).toFixed(1)}%
                            </td>
                          ))}
                          <td style={{ padding:"8px 11px" }}>
                            <span style={{ background:rpb, border:`1px solid ${rpc}`, borderRadius:4, padding:"3px 8px", fontSize:9, color:rpc, fontWeight:600, whiteSpace:"nowrap" }}>
                              {row.risk}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
            <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:16 }}>
              <div style={{ background:"#0F172A", border:"1px solid #1A2640", borderRadius:8, padding:16 }}>
                <div style={{ fontSize:10, color:"#475569", letterSpacing:"0.1em", marginBottom:10 }}>LIVE MARKET CONTEXT — MARCH 2026</div>
                <div style={{ fontSize:12, color:"#475569", lineHeight:1.85 }}>
                  • Brent crude: ~$100–106/bbl (up ~$32 from a year ago, Mar 26 2026)<br />
                  • Strait of Hormuz: ~20% of global daily oil supply transits through<br />
                  • RBA hiked 4.10% in March (split 5-4 decision) — 2nd consecutive hike<br />
                  • CPI: 3.8% (Jan 2026 monthly print), vs 1.9% low in Jun 2025<br />
                  • Oil at $130–150 sustained likely to cause recession (Perpetual)<br />
                  • $230–300 needed to destroy 20% of demand (Perpetual, Mar 2026)<br />
                  • RBA: "conflict in the Middle East results in sharply higher fuel prices, which, if sustained, will add to inflation" (Mar 2026 MPD)
                </div>
              </div>
              <div style={{ background:"#0F172A", border:"1px solid #1A2640", borderRadius:8, padding:16 }}>
                <div style={{ fontSize:10, color:"#475569", letterSpacing:"0.1em", marginBottom:10 }}>DATA SOURCES</div>
                <div style={{ fontSize:12, color:"#475569", lineHeight:1.85 }}>
                  • RBA Monetary Policy Decision, Mar 18 2026 — cash rate hike to 4.10%<br />
                  • RBA Statement on Monetary Policy, Feb 2026<br />
                  • Cotality/CoreLogic Home Value Index, Feb 2026<br />
                  • Roy Morgan Mortgage Stress — 26.6% (1.319M) at risk Mar 2026<br />
                  • APRA housing arrears: 1.6% of credit 30+ days overdue (2025)<br />
                  • AMP Economics (Diana Mousina): fuel CPI impact modelling<br />
                  • RBA FSR Oct 2025: double-trigger default research<br />
                  • Perpetual Weekly Economic Update, Mar 2026<br />
                  • FRED / Fortune / OilPriceAPI: Brent live ~$106/bbl (Mar 27, 2026)
                </div>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
