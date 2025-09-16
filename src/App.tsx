import React, { useEffect, useMemo, useState } from "react";

/** ================= App 設定 ================= */
const STORAGE_KEY = "trade_journal_plan_review_v1" as const;
/** 若你把 /api 部署在別的網域，這裡填入完整 base，例如：
 *  const API_BASE = "https://your-app.vercel.app";
 *  或用環境變數：在 Vercel 設定 REACT_APP_API_BASE
 */
const API_BASE = (process.env.REACT_APP_API_BASE || "").replace(/\/$/, "");

/** ================ 型別定義 ================ */
export type Side = "Long" | "Short" | "Call" | "Put";

export interface Settings {
  accountEquity: number;
  riskPerTradePct: number;
  dailyRiskPct: number;
}

export interface Plan {
  id: string;
  date: string; // YYYY-MM-DD
  symbol: string;
  side: Side;
  planEntry: string;
  stop: string;
  target: string;
  strategy: string;
  confidence: number;
  reason: string;
}

export interface Review {
  id: string;
  date: string; // 與 plan.date 對應
  planId: string;
  symbol: string;
  side: Side;
  qty: number;
  multiplier: number;
  fees: number;
  didEnter: boolean;
  entry: string;
  exit: string;
  followedPlan: boolean;
  exitReason: string;
  learn: string;
  pnl: number;
  pnlPct: number;
  R: number;
}

export interface StateShape {
  settings: Settings;
  plans: Plan[];
  reviews: Review[];
}

/** ================ 小工具 ================ */
function uid(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}
function defaultState(): StateShape {
  return {
    plans: [],
    reviews: [],
    settings: {
      accountEquity: 1_000_000,
      riskPerTradePct: 0.5,
      dailyRiskPct: 1.5,
    },
  };
}
function loadState(): StateShape {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    return JSON.parse(raw) as StateShape;
  } catch {
    return defaultState();
  }
}
function saveState(state: StateShape): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}
function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}
function round3(n: number): number {
  return Math.round((Number(n) || 0) * 1000) / 1000;
}
function formatNumber(n: number): string {
  const val = Number(n) || 0;
  return val.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

/** ================ Yahoo Finance 代理 API ================ */
/** 盤後/延長報價（美股有 postMarketPrice；台股多半沒有） */
async function yfQuote(symbol: string): Promise<{
  symbol: string;
  regularMarketPrice: number | null;
  postMarketPrice: number | null;
  postMarketTime: number | null;
}> {
  const r = await fetch(
    `${API_BASE}/api/yf-quote?symbol=${encodeURIComponent(symbol)}`
  );
  if (!r.ok) throw new Error(`quote error ${r.status}`);
  const j = await r.json();
  return {
    symbol: j.symbol,
    regularMarketPrice: j.regularMarketPrice ?? null,
    postMarketPrice: j.postMarketPrice ?? null,
    postMarketTime: j.postMarketTime ?? null,
  };
}

/** 指定日期（或最近交易日）的收盤價 */
async function yfClose(
  symbol: string,
  date: string
): Promise<{ close: number | null; dateMatched: string | null }> {
  const r = await fetch(
    `${API_BASE}/api/yf-close?symbol=${encodeURIComponent(symbol)}&date=${date}`
  );
  if (!r.ok) throw new Error(`close error ${r.status}`);
  const j = await r.json();
  return { close: j.close ?? null, dateMatched: j.dateMatched ?? null };
}

/** ================ App ================ */
const tabs: { id: "plan" | "review" | "dash"; name: string }[] = [
  { id: "plan", name: "盤前計畫" },
  { id: "review", name: "盤後檢討" },
  { id: "dash", name: "儀表板" },
];

export default function App(): JSX.Element {
  const [tab, setTab] = useState<"plan" | "review" | "dash">("plan");
  const [state, setState] = useState<StateShape>(loadState());

  useEffect(() => {
    saveState(state);
  }, [state]);

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 p-4 md:p-8">
      <div className="max-w-5xl mx-auto">
        <header className="mb-4 md:mb-6">
          <h1 className="text-2xl md:text-3xl font-bold">盤前/盤後 交易日誌</h1>
          <p className="text-sm text-neutral-500">
            不干擾盤中｜本機儲存｜可 CSV 匯出/匯入
          </p>
        </header>

        <nav className="flex gap-2 mb-6">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-3 py-2 rounded-2xl text-sm font-medium border ${
                tab === t.id
                  ? "bg-black text-white"
                  : "bg-white hover:bg-neutral-100"
              }`}
            >
              {t.name}
            </button>
          ))}
          <div className="ml-auto flex items-center gap-2">
            <ExportCSV state={state} />
            <ImportCSV onImport={(s) => setState(s)} />
          </div>
        </nav>

        {tab === "plan" && <PlanPage state={state} setState={setState} />}
        {tab === "review" && <ReviewPage state={state} setState={setState} />}
        {tab === "dash" && <Dashboard state={state} setState={setState} />}

        <footer className="mt-10 text-xs text-neutral-400">
          本工具為單機版，所有資料僅存於瀏覽器的 localStorage。
        </footer>
      </div>
    </div>
  );
}

/** ================ 區塊元件 ================ */
function Section({
  title,
  children,
  right,
}: {
  title: string;
  children: React.ReactNode;
  right?: React.ReactNode;
}): JSX.Element {
  return (
    <section className="bg-white rounded-2xl shadow-sm border p-4 md:p-6 mb-6">
      <div className="flex items-center mb-4">
        <h2 className="text-lg font-semibold">{title}</h2>
        <div className="ml-auto">{right}</div>
      </div>
      {children}
    </section>
  );
}

function Stat({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}): JSX.Element {
  return (
    <div className="bg-neutral-50 border rounded-xl p-3">
      <div className="text-xs text-neutral-500">{label}</div>
      <div className="text-base font-semibold">{value}</div>
    </div>
  );
}

function PlanPage({
  state,
  setState,
}: {
  state: StateShape;
  setState: React.Dispatch<React.SetStateAction<StateShape>>;
}): JSX.Element {
  const [draft, setDraft] = useState<Plan>(() => ({
    id: "",
    date: new Date().toISOString().slice(0, 10),
    symbol: "",
    side: "Long",
    planEntry: "",
    stop: "",
    target: "",
    strategy: "",
    confidence: 3,
    reason: "",
  }));

  const todayPlans = useMemo(
    () => state.plans.filter((p) => p.date === draft.date),
    [state.plans, draft.date]
  );

  const accountEquity = state.settings.accountEquity || 0;
  const riskPerTrade =
    (accountEquity * (state.settings.riskPerTradePct || 0)) / 100 || 0;
  const dailyRisk =
    (accountEquity * (state.settings.dailyRiskPct || 0)) / 100 || 0;
  const usedRisk = todayPlans.reduce((acc, p) => {
    const entry = parseFloat(p.planEntry);
    const stop = parseFloat(p.stop);
    if (!isFinite(entry) || !isFinite(stop) || entry === stop) return acc;
    const perShareRisk = Math.abs(entry - stop);
    return acc + perShareRisk;
  }, 0);

  function addPlan(): void {
    if (!draft.symbol || !draft.planEntry || !draft.stop) return;
    const item: Plan = { ...draft, id: uid() };
    setState((prev) => ({ ...prev, plans: [item, ...prev.plans] }));
    setDraft((d) => ({
      ...d,
      symbol: "",
      planEntry: "",
      stop: "",
      target: "",
      reason: "",
    }));
  }

  function removePlan(id: string): void {
    setState((prev) => ({
      ...prev,
      plans: prev.plans.filter((p) => p.id !== id),
      reviews: prev.reviews.filter((r) => r.planId !== id),
    }));
  }

  return (
    <>
      <Section
        title="今日風險控管"
        right={<Settings state={state} setState={setState} compact />}
      >
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
          <Stat label="帳戶權益" value={formatNumber(accountEquity)} />
          <Stat label="單筆允許風險" value={formatNumber(riskPerTrade)} />
          <Stat label="當日總風險上限" value={formatNumber(dailyRisk)} />
          <Stat label="今日已規劃風險(估)" value={formatNumber(usedRisk)} />
        </div>
      </Section>

      <Section title="新增觀察標的（盤前）">
        <PlanForm draft={draft} setDraft={setDraft} onAdd={addPlan} />
      </Section>

      <Section title="今日觀察清單">
        <PlanTable plans={todayPlans} onRemove={removePlan} />
      </Section>

      <Section title="全部觀察清單">
        <PlanTable plans={state.plans} onRemove={removePlan} />
      </Section>
    </>
  );
}

function Settings({
  state,
  setState,
  compact = false,
}: {
  state: StateShape;
  setState: React.Dispatch<React.SetStateAction<StateShape>>;
  compact?: boolean;
}): JSX.Element {
  const s = state.settings;
  return (
    <div className={`flex ${compact ? "gap-2" : "gap-3"} items-center text-sm`}>
      <label className="flex items-center gap-1">
        權益
        <input
          type="number"
          className="input"
          value={s.accountEquity}
          onChange={(e) =>
            setState((prev) => ({
              ...prev,
              settings: {
                ...prev.settings,
                accountEquity: Number(e.target.value),
              },
            }))
          }
          style={{ width: 100 }}
        />
      </label>
      <label className="flex items-center gap-1">
        單筆風險%
        <input
          type="number"
          className="input"
          value={s.riskPerTradePct}
          onChange={(e) =>
            setState((prev) => ({
              ...prev,
              settings: {
                ...prev.settings,
                riskPerTradePct: Number(e.target.value),
              },
            }))
          }
          style={{ width: 70 }}
        />
      </label>
      <label className="flex items-center gap-1">
        當日風險%
        <input
          type="number"
          className="input"
          value={s.dailyRiskPct}
          onChange={(e) =>
            setState((prev) => ({
              ...prev,
              settings: {
                ...prev.settings,
                dailyRiskPct: Number(e.target.value),
              },
            }))
          }
          style={{ width: 70 }}
        />
      </label>
    </div>
  );
}

function PlanForm({
  draft,
  setDraft,
  onAdd,
}: {
  draft: Plan;
  setDraft: React.Dispatch<React.SetStateAction<Plan>>;
  onAdd: () => void;
}): JSX.Element {
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      <div className="col-span-2 md:col-span-1">
        <label className="label">日期</label>
        <input
          type="date"
          className="input w-full"
          value={draft.date}
          onChange={(e) => setDraft({ ...draft, date: e.target.value })}
        />
      </div>
      <div>
        <label className="label">代碼</label>
        <input
          className="input w-full"
          value={draft.symbol}
          onChange={(e) => setDraft({ ...draft, symbol: e.target.value })}
          placeholder="2330.TW / AAPL"
        />
        <div className="text-[11px] text-neutral-500 mt-1">
          台股可填 2330.TW，美股如 AAPL。
        </div>
      </div>
      <div>
        <label className="label">方向</label>
        <select
          className="input w-full"
          value={draft.side}
          onChange={(e) => setDraft({ ...draft, side: e.target.value as Side })}
        >
          <option>Long</option>
          <option>Short</option>
          <option>Call</option>
          <option>Put</option>
        </select>
      </div>
      <div>
        <label className="label">計畫進場價</label>
        <input
          type="number"
          className="input w-full"
          value={draft.planEntry}
          onChange={(e) => setDraft({ ...draft, planEntry: e.target.value })}
        />
      </div>
      <div>
        <label className="label">停損價</label>
        <input
          type="number"
          className="input w-full"
          value={draft.stop}
          onChange={(e) => setDraft({ ...draft, stop: e.target.value })}
        />
      </div>
      <div>
        <label className="label">停利價</label>
        <input
          type="number"
          className="input w-full"
          value={draft.target}
          onChange={(e) => setDraft({ ...draft, target: e.target.value })}
        />
      </div>
      <div>
        <label className="label">策略/條件</label>
        <input
          className="input w-full"
          value={draft.strategy}
          onChange={(e) => setDraft({ ...draft, strategy: e.target.value })}
          placeholder="15/10 ↑ 15/30、外資連3買…"
        />
      </div>
      <div>
        <label className="label">信心等級</label>
        <input
          type="range"
          min={1}
          max={5}
          value={draft.confidence}
          onChange={(e) =>
            setDraft({ ...draft, confidence: Number(e.target.value) })
          }
          className="w-full"
        />
        <div className="text-xs text-neutral-500">{draft.confidence} / 5</div>
      </div>
      <div className="md:col-span-2">
        <label className="label">計畫原因</label>
        <textarea
          className="input w-full h-20"
          value={draft.reason}
          onChange={(e) => setDraft({ ...draft, reason: e.target.value })}
          placeholder="事件/型態/籌碼…"
        />
      </div>
      <div className="col-span-2 md:col-span-4 flex justify-end">
        <button onClick={onAdd} className="btn">
          新增到清單
        </button>
      </div>
    </div>
  );
}

function PlanTable({
  plans,
  onRemove,
}: {
  plans: Plan[];
  onRemove: (id: string) => void;
}): JSX.Element {
  if (!plans.length)
    return <div className="text-sm text-neutral-500">尚無資料</div>;
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead>
          <tr className="text-left border-b">
            <th className="p-2">日期</th>
            <th className="p-2">代碼</th>
            <th className="p-2">方向</th>
            <th className="p-2">進場</th>
            <th className="p-2">停損</th>
            <th className="p-2">停利</th>
            <th className="p-2">策略</th>
            <th className="p-2">信心</th>
            <th className="p-2">原因</th>
            <th className="p-2"></th>
          </tr>
        </thead>
        <tbody>
          {plans.map((p) => (
            <tr key={p.id} className="border-b hover:bg-neutral-50">
              <td className="p-2 whitespace-nowrap">{p.date}</td>
              <td className="p-2">{p.symbol}</td>
              <td className="p-2">{p.side}</td>
              <td className="p-2">{p.planEntry}</td>
              <td className="p-2">{p.stop}</td>
              <td className="p-2">{p.target}</td>
              <td className="p-2">{p.strategy}</td>
              <td className="p-2">{p.confidence}</td>
              <td className="p-2 max-w-[20ch] truncate" title={p.reason}>
                {p.reason}
              </td>
              <td className="p-2 text-right">
                <button
                  className="text-red-600 hover:underline"
                  onClick={() => onRemove(p.id)}
                >
                  刪除
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** ================ 盤後檢討（整合 Yahoo API） ================ */
function ReviewPage({
  state,
  setState,
}: {
  state: StateShape;
  setState: React.Dispatch<React.SetStateAction<StateShape>>;
}): JSX.Element {
  const [date, setDate] = useState<string>(
    new Date().toISOString().slice(0, 10)
  );
  const todaysPlans = useMemo(
    () => state.plans.filter((p) => p.date === date),
    [state.plans, date]
  );
  const todaysReviews = useMemo(
    () => state.reviews.filter((r) => r.date === date),
    [state.reviews, date]
  );

  function getReviewForPlan(planId: string): Review | undefined {
    return todaysReviews.find((r) => r.planId === planId);
  }

  function upsertReview(plan: Plan, patch: Partial<Review>): void {
    const existing = state.reviews.find(
      (r) => r.planId === plan.id && r.date === plan.date
    );
    const merged: Review = existing
      ? ({ ...existing, ...patch } as Review)
      : {
          id: uid(),
          date: plan.date,
          planId: plan.id,
          symbol: plan.symbol,
          side: plan.side,
          qty: 1,
          multiplier: 1,
          fees: 0,
          didEnter: false,
          entry: "",
          exit: "",
          followedPlan: true,
          exitReason: "",
          learn: "",
          pnl: 0,
          pnlPct: 0,
          R: 0,
        };

    const m: Review = { ...merged, ...patch } as Review;
    const entry = parseFloat(m.entry);
    const exit = parseFloat(m.exit);
    const qty = Number(m.qty) || 0;
    const mult = Number(m.multiplier) || 1;
    const fees = Number(m.fees) || 0;
    const stop = parseFloat(
      state.plans.find((p) => p.id === m.planId)?.stop ?? ""
    );
    if (m.didEnter && isFinite(entry) && isFinite(exit) && qty > 0) {
      const dir = m.side === "Short" || m.side === "Put" ? -1 : 1;
      const pnlPer = (exit - entry) * dir;
      const pnl = pnlPer * qty * mult - fees;
      const cost = Math.abs(entry) * qty * mult;
      const pnlPct = cost ? (pnl / cost) * 100 : 0;
      const risk =
        isFinite(stop) && stop !== entry
          ? Math.abs(entry - stop) * qty * mult
          : 0;
      const R = risk ? pnl / risk : 0;
      m.pnl = round2(pnl);
      m.pnlPct = round2(pnlPct);
      m.R = round3(R);
    }

    setState((prev) =>
      existing
        ? {
            ...prev,
            reviews: prev.reviews.map((r) => (r.id === existing!.id ? m : r)),
          }
        : { ...prev, reviews: [m, ...prev.reviews] }
    );
  }

  return (
    <>
      <Section title="選擇日期">
        <input
          type="date"
          className="input"
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
      </Section>

      <Section title="盤前 → 盤後 對照（逐筆檢討）">
        {!todaysPlans.length && (
          <div className="text-sm text-neutral-500">
            本日沒有盤前計畫，請於「盤前計畫」頁新增。
          </div>
        )}
        <div className="space-y-4">
          {todaysPlans.map((plan) => (
            <div key={plan.id} className="border rounded-xl p-4">
              <div className="flex flex-wrap gap-2 text-sm mb-3">
                <Badge>日期 {plan.date}</Badge>
                <Badge>代碼 {plan.symbol}</Badge>
                <Badge>方向 {plan.side}</Badge>
                <Badge>進場 {plan.planEntry}</Badge>
                <Badge>停損 {plan.stop}</Badge>
                {plan.target && <Badge>停利 {plan.target}</Badge>}
                {plan.strategy && <Badge>策略 {plan.strategy}</Badge>}
                <Badge>信心 {plan.confidence}/5</Badge>
              </div>
              <ReviewEditor
                plan={plan}
                review={getReviewForPlan(plan.id)}
                onChange={(patch) => upsertReview(plan, patch)}
              />
            </div>
          ))}
        </div>
      </Section>

      <Section title="本日檢討清單">
        <ReviewTable rows={todaysReviews} />
      </Section>
    </>
  );
}

function Badge({ children }: { children: React.ReactNode }): JSX.Element {
  return (
    <span className="bg-neutral-100 border px-2 py-1 rounded-xl">
      {children}
    </span>
  );
}

function ReviewEditor({
  plan,
  review,
  onChange,
}: {
  plan: Plan;
  review: Review | undefined;
  onChange: (patch: Partial<Review>) => void;
}): JSX.Element {
  const r = review ?? ({} as Review);
  const [loading, setLoading] = useState<"close" | "post" | null>(null);
  const [hint, setHint] = useState<string>("");

  async function handleFillClose() {
    try {
      setLoading("close");
      setHint("");
      const { close, dateMatched } = await yfClose(plan.symbol, plan.date);
      if (close != null) {
        onChange({ exit: String(close) });
        setHint(
          dateMatched && dateMatched !== plan.date
            ? `已帶入 ${dateMatched} 的收盤價`
            : "已帶入收盤價"
        );
      } else {
        setHint("找不到收盤價（可能非交易日或代碼不支援）");
      }
    } catch (e: any) {
      setHint("讀取收盤價失敗：" + (e?.message || String(e)));
    } finally {
      setLoading(null);
    }
  }

  async function handleFillPost() {
    try {
      setLoading("post");
      setHint("");
      const q = await yfQuote(plan.symbol);
      const px = q.postMarketPrice ?? q.regularMarketPrice ?? null;
      if (px != null) {
        onChange({ exit: String(px) });
        setHint(
          q.postMarketPrice ? "已帶入盤後價" : "未提供盤後價，改帶入一般報價"
        );
      } else {
        setHint("拿不到報價（代碼或市場不支援）");
      }
    } catch (e: any) {
      setHint("讀取盤後價失敗：" + (e?.message || String(e)));
    } finally {
      setLoading(null);
    }
  }

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
      <div>
        <label className="label">是否進場</label>
        <select
          className="input w-full"
          value={r.didEnter ? "Y" : "N"}
          onChange={(e) => onChange({ didEnter: e.target.value === "Y" })}
        >
          <option value="N">否</option>
          <option value="Y">是</option>
        </select>
      </div>
      <div>
        <label className="label">張數/口數</label>
        <input
          type="number"
          className="input w-full"
          value={r.qty ?? 1}
          onChange={(e) => onChange({ qty: Number(e.target.value) })}
        />
      </div>
      <div>
        <label className="label">乘數（期貨）</label>
        <input
          type="number"
          className="input w-full"
          value={r.multiplier ?? 1}
          onChange={(e) => onChange({ multiplier: Number(e.target.value) })}
        />
      </div>
      <div>
        <label className="label">手續費/稅</label>
        <input
          type="number"
          className="input w-full"
          value={r.fees ?? 0}
          onChange={(e) => onChange({ fees: Number(e.target.value) })}
        />
      </div>
      <div>
        <label className="label">實際進場價</label>
        <input
          type="number"
          className="input w-full"
          value={r.entry ?? ""}
          onChange={(e) => onChange({ entry: e.target.value })}
        />
      </div>
      <div>
        <div className="flex items-center justify-between">
          <label className="label">出場價</label>
          <div className="flex gap-2">
            <button
              disabled={loading !== null}
              className="btn px-3 py-1 text-xs"
              onClick={handleFillClose}
            >
              {loading === "close" ? "讀取中…" : "帶入收盤價"}
            </button>
            <button
              disabled={loading !== null}
              className="btn px-3 py-1 text-xs"
              onClick={handleFillPost}
            >
              {loading === "post" ? "讀取中…" : "帶入盤後價"}
            </button>
          </div>
        </div>
        <input
          type="number"
          className="input w-full"
          value={r.exit ?? ""}
          onChange={(e) => onChange({ exit: e.target.value })}
        />
        {hint && (
          <div className="text-[11px] text-neutral-500 mt-1">{hint}</div>
        )}
      </div>
      <div>
        <label className="label">依計畫出場</label>
        <select
          className="input w-full"
          value={r.followedPlan ? "Y" : "N"}
          onChange={(e) => onChange({ followedPlan: e.target.value === "Y" })}
        >
          <option value="Y">是</option>
          <option value="N">否</option>
        </select>
      </div>
      <div>
        <label className="label">出場原因</label>
        <input
          className="input w-full"
          value={r.exitReason ?? ""}
          onChange={(e) => onChange({ exitReason: e.target.value })}
        />
      </div>
      <div className="md:col-span-2">
        <label className="label">今日學到什麼</label>
        <textarea
          className="input w-full h-20"
          value={r.learn ?? ""}
          onChange={(e) => onChange({ learn: e.target.value })}
        />
      </div>
      <div className="grid grid-cols-3 gap-3 col-span-2 md:col-span-4">
        <Stat label="PnL" value={formatNumber(r.pnl || 0)} />
        <Stat label="PnL %" value={`${round2(r.pnlPct || 0)}%`} />
        <Stat label="R 倍數" value={round3(r.R || 0)} />
      </div>
    </div>
  );
}

function ReviewTable({ rows }: { rows: Review[] }): JSX.Element {
  if (!rows.length)
    return <div className="text-sm text-neutral-500">尚無檢討資料</div>;
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead>
          <tr className="text-left border-b">
            <th className="p-2">日期</th>
            <th className="p-2">代碼</th>
            <th className="p-2">方向</th>
            <th className="p-2">進場</th>
            <th className="p-2">出場</th>
            <th className="p-2">張/口</th>
            <th className="p-2">PnL</th>
            <th className="p-2">PnL%</th>
            <th className="p-2">R</th>
            <th className="p-2">依計畫?</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b hover:bg-neutral-50">
              <td className="p-2 whitespace-nowrap">{r.date}</td>
              <td className="p-2">{r.symbol}</td>
              <td className="p-2">{r.side}</td>
              <td className="p-2">{r.entry}</td>
              <td className="p-2">{r.exit}</td>
              <td className="p-2">{r.qty}</td>
              <td className="p-2">{formatNumber(r.pnl)}</td>
              <td className="p-2">{round2(r.pnlPct)}%</td>
              <td className="p-2">{round3(r.R)}</td>
              <td className="p-2">{r.followedPlan ? "是" : "否"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 儀表板（簡版，沿用你原本統計） */
function Dashboard({
  state,
}: {
  state: StateShape;
  setState: React.Dispatch<React.SetStateAction<StateShape>>;
}): JSX.Element {
  const rows = state.reviews;
  const stats = useMemo(() => summarize(rows), [rows]);
  return (
    <>
      <Section title="總覽（全部期間）">
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3 text-sm">
          <Stat label="交易筆數" value={rows.length} />
          <Stat label="勝率" value={`${round2(stats.winRate * 100)}%`} />
          <Stat label="平均盈虧" value={formatNumber(stats.avgPnl)} />
          <Stat label="平均 R" value={round3(stats.avgR)} />
          <Stat label="總 PnL" value={formatNumber(stats.totalPnl)} />
          <Stat label="期望值 (EV)" value={formatNumber(stats.ev)} />
        </div>
      </Section>
    </>
  );
}

function summarize(rows: Review[]): {
  winRate: number;
  avgPnl: number;
  totalPnl: number;
  avgR: number;
  ev: number;
} {
  if (!rows.length)
    return { winRate: 0, avgPnl: 0, totalPnl: 0, avgR: 0, ev: 0 };
  const wins = rows.filter((r) => (r.pnl ?? 0) > 0).length;
  const totalPnl = rows.reduce((a, r) => a + (Number(r.pnl) || 0), 0);
  const avgPnl = totalPnl / rows.length;
  const avgR = rows.reduce((a, r) => a + (Number(r.R) || 0), 0) / rows.length;
  const winRate = wins / rows.length;
  const avgWin = average(
    rows.filter((r) => (r.pnl ?? 0) > 0).map((r) => r.pnl)
  );
  const avgLoss = average(
    rows.filter((r) => (r.pnl ?? 0) <= 0).map((r) => r.pnl)
  );
  const ev = winRate * (avgWin || 0) + (1 - winRate) * (avgLoss || 0);
  return { winRate, avgPnl, totalPnl, avgR, ev };
}
function average(arr: number[]): number {
  if (!arr.length) return 0;
  return arr.reduce((a, b) => a + Number(b), 0) / arr.length;
}

/** 匯出/匯入（你原本的功能，略調整語法穩定性） */
function ExportCSV({ state }: { state: StateShape }): JSX.Element {
  function toCSV(): void {
    const rows: string[] = [];
    rows.push(
      [
        "type",
        "id",
        "date",
        "symbol",
        "side",
        "planEntry",
        "stop",
        "target",
        "strategy",
        "confidence",
        "reason",
        "planId",
        "qty",
        "multiplier",
        "fees",
        "didEnter",
        "entry",
        "exit",
        "followedPlan",
        "exitReason",
        "learn",
        "pnl",
        "pnlPct",
        "R",
      ].join(",")
    );
    for (const p of state.plans) {
      rows.push(
        [
          "plan",
          p.id,
          p.date,
          p.symbol,
          p.side,
          p.planEntry,
          p.stop,
          p.target,
          p.strategy,
          String(p.confidence),
          p.reason,
        ]
          .map(csvCell)
          .join(",")
      );
    }
    for (const r of state.reviews) {
      rows.push(
        [
          "review",
          r.id,
          r.date,
          r.symbol,
          r.side,
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          r.planId,
          String(r.qty),
          String(r.multiplier),
          String(r.fees),
          String(r.didEnter),
          r.entry,
          r.exit,
          String(r.followedPlan),
          r.exitReason,
          r.learn,
          String(r.pnl),
          String(r.pnlPct),
          String(r.R),
        ]
          .map(csvCell)
          .join(",")
      );
    }
    const blob = new Blob([rows.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `journal_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <button
      onClick={toCSV}
      className="px-3 py-2 border rounded-2xl text-sm bg-white hover:bg-neutral-100"
    >
      匯出 CSV
    </button>
  );
}
function ImportCSV({
  onImport,
}: {
  onImport: (s: StateShape) => void;
}): JSX.Element {
  function parseCSV(text: string): StateShape {
    const lines = text.split(/\r?\n/).filter(Boolean);
    lines.shift(); // header
    const get = (row: string[], i: number) => row[i] ?? "";
    const plans: Plan[] = [];
    const reviews: Review[] = [];
    for (const line of lines) {
      const row = splitCSV(line);
      const type = get(row, 0);
      if (type === "plan") {
        plans.push({
          id: get(row, 1),
          date: get(row, 2),
          symbol: get(row, 3),
          side: get(row, 4) as Side,
          planEntry: get(row, 5),
          stop: get(row, 6),
          target: get(row, 7),
          strategy: get(row, 8),
          confidence: Number(get(row, 9) || 3),
          reason: get(row, 10),
        });
      } else if (type === "review") {
        reviews.push({
          id: get(row, 1),
          date: get(row, 2),
          symbol: get(row, 3),
          side: get(row, 4) as Side,
          planId: get(row, 12),
          qty: Number(get(row, 13) || 1),
          multiplier: Number(get(row, 14) || 1),
          fees: Number(get(row, 15) || 0),
          didEnter: get(row, 16) === "true" || get(row, 16) === "Y",
          entry: get(row, 17),
          exit: get(row, 18),
          followedPlan: get(row, 19) === "true" || get(row, 19) === "Y",
          exitReason: get(row, 20),
          learn: get(row, 21),
          pnl: Number(get(row, 22) || 0),
          pnlPct: Number(get(row, 23) || 0),
          R: Number(get(row, 24) || 0),
        });
      }
    }
    return { plans, reviews, settings: loadState().settings };
  }
  function onFile(e: React.ChangeEvent<HTMLInputElement>): void {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        onImport(parseCSV(String(reader.result)));
      } catch (err) {
        alert("CSV 匯入失敗：" + err);
      }
    };
    reader.readAsText(f);
  }
  return (
    <label className="px-3 py-2 border rounded-2xl text-sm bg-white hover:bg-neutral-100 cursor-pointer">
      匯入 CSV
      <input type="file" accept=".csv" className="hidden" onChange={onFile} />
    </label>
  );
}
function csvCell(v: unknown): string {
  const s = String(v ?? "");
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}
function splitCSV(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQ) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') {
        inQ = false;
      } else cur += c;
    } else {
      if (c === ",") {
        out.push(cur);
        cur = "";
      } else if (c === '"') {
        inQ = true;
      } else cur += c;
    }
  }
  out.push(cur);
  return out;
}
