import "server-only";
import { randomUUID } from "node:crypto";
import { Bot, InlineKeyboard, session, type Context, type SessionFlavor } from "grammy";
import { addDays, atTime } from "@/lib/dates";
import { formatQty } from "@/lib/format";
import { AB_SET_KG, CATEGORIES, CATEGORY_LABEL, PERIOD_MALAY, periodOfTime } from "@/lib/labels";
import { similarProblems } from "@/lib/problems";
import { itemsOf, stockOf } from "@/lib/stock";
import { convertQty, friendlyQty } from "@/lib/units";
import type { Product, Purchase } from "@/lib/types";
import { parseLogMessage } from "@/lib/ai/parse";
import { DONE, FLOWS, looksLikeDripForm, looksLikePolybagForm, looksLikeSprayForm, looksLikeStockForm, fitsOpenQuestion, giveAnswer, makeCtx, nextQuestion, photoIds, prefill, rows, type Draft, type FlowCtx, type FlowId, type FlowState, type Option } from "./flows";
import { getTelegramUser, loadCatalog, loadProblems, loadStockData, persist, removePhotos, sessionStorage, undo, uploadPhoto, type Save } from "./store";

// The Telegram bot. "hi" shows two buttons: Main Supplies and Records.
// Wording: Malay first, English in brackets.

type Session = { flow?: FlowId; step: number; draft: Draft; values: string[]; raw?: string; at?: number };
type BotContext = Context & SessionFlavor<Session>;

// An unfinished flow is dropped after this long, so one odd message can't block the next ones.
const FLOW_TTL_MS = 30 * 60 * 1000;

const GREETING = /^(hi+|hai+|hello|helo|hey|menu|mula|start|salam|assalamualaikum)\b[\s!.]*$/i;

const homeKeyboard = new InlineKeyboard().text("📦 Main Supplies", "m:supply").text("📋 Records", "m:records");
const recordsKeyboard = new InlineKeyboard()
  .text("🪣 Stock AB", "f:stock_ab").row()
  .text("💧 Titisan harian (daily drip)", "f:drip").row()
  .text("🌱 Polybag pagi / petang", "f:polybag").row()
  .text("🧪 Racun + Foliar", "f:spray").row()
  .text("⚠️ Masalah (problem)", "f:problem");
const HOME_TEXT = "🌶️ Kebun Cili — nak catat apa?\n(What do you want to log?)";
const RECORDS_TEXT = "📋 Records — pilih satu: (pick one)";

const confirmKeyboard = new InlineKeyboard()
  .text("✅ Betul, simpan", "c:ok").row()
  .text("🔁 Ulang", "c:redo").text("❌ Batal", "c:no");

const COPY_MAX = 256;

function keyboardFor(options: Option[] = [], kb = new InlineKeyboard()) {
  rows(options).forEach((row) => {
    row.forEach((o) => kb.text(o.label, `w:${options.indexOf(o)}`));
    kb.row();
  });
  return kb;
}

const afterSaveKeyboard = (token: string) => new InlineKeyboard().text("↩️ Salah? Padam", `d:${token}`).text("🏠 Menu", "m:home");

// Clears the flow. Photos uploaded for a problem that was never saved are removed.
async function reset(ctx: BotContext, { keepPhotos = false } = {}) {
  const s = ctx.session;
  if (!keepPhotos && s.flow === "problem") await removePhotos(photoIds(s.draft));
  ctx.session = { step: 0, draft: {}, values: [] };
}

const escapeHtml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const isStale = (s: Session) => Date.now() - (s.at ?? 0) > FLOW_TTL_MS;

// Shows the next unanswered question, or the summary once everything is filled in.
async function ask(ctx: BotContext) {
  const s = ctx.session;
  s.at = Date.now();
  const catalog = await loadCatalog();
  const q = nextQuestion(s as FlowState, catalog);
  if (q) {
    s.values = q.options.map((o) => o.value);
    // A form goes in a code block with a "copy" button under it (Telegram allows up to 256 characters).
    if (q.form) {
      const kb = q.form.length <= COPY_MAX ? new InlineKeyboard().copyText("📋 Salin borang (copy form)", q.form).row() : new InlineKeyboard();
      keyboardFor(q.options, kb);
      await ctx.reply(`${escapeHtml(q.text)}\n\n<pre><code class="language-borang">${escapeHtml(q.form)}</code></pre>`, {
        parse_mode: "HTML",
        reply_markup: kb.inline_keyboard.some((row) => row.length) ? kb : undefined,
      });
    } else await ctx.reply(q.text, { reply_markup: q.options.length ? keyboardFor(q.options) : undefined });
    return;
  }
  s.values = [];
  const fc = makeCtx(s.draft, catalog);
  // A typed sentence is saved straight away; the Padam button is the safety net.
  if (s.raw) await save(ctx, fc, true);
  else await ctx.reply(FLOWS[s.flow!].summary(fc), { reply_markup: confirmKeyboard });
}

// A form pasted without pressing the button first. A polybag form says pagi / petang
// itself (or it's taken from the time now) and has its own number of lines.
async function startWithForm(ctx: BotContext, flow: FlowId, text: string) {
  await reset(ctx);
  const draft: Draft =
    flow === "polybag" ? { period: periodOfTime(makeCtx({}, await loadCatalog()).nowTime), count: 5 } : flow === "spray" ? { pick: [], picked: [] } : {};
  ctx.session = { flow, step: 0, draft, values: [] };
  nextQuestion(ctx.session as FlowState, await loadCatalog()); // moves to the form question
  await answer(ctx, text);
}

async function start(ctx: BotContext, id: FlowId, draft: Draft = {}) {
  await reset(ctx);
  ctx.session = { flow: id, step: 0, draft, values: [] };
  await ctx.reply(`${FLOWS[id].title}\n(Taip /batal untuk berhenti. Type /batal to stop.)`);
  await ask(ctx);
}

async function answer(ctx: BotContext, raw: string) {
  const { error } = giveAnswer(ctx.session as FlowState, raw, await loadCatalog());
  if (error) await ctx.reply(error);
  else await ask(ctx);
}

// Stock left of the products a save touched, e.g. "📦 Baki: Daltarin 10EC 940 ml".
async function stockLines(productIds: string[]) {
  if (productIds.length === 0) return "";
  const { products, purchases, activities } = await loadStockData();
  const out = unique(productIds).flatMap((id) => {
    const p = products.find((x) => x.id === id);
    if (!p) return [];
    const s = stockOf(p, purchases, activities, products);
    if (s.purchases === 0) return [`📦 ${p.name}: belum ada stok dicatat`];
    if (s.ab) return [`📦 Baki ${p.name}: A ${formatQty(s.ab.aLeftKg, "kg")} · B ${formatQty(s.ab.bLeftKg, "kg")}`];
    return [`📦 Baki ${p.name}: ${friendlyQty(s.left, p.unit)}`];
  });
  return out.length ? `\n\n${out.join("\n")}` : "";
}
const unique = <T,>(list: T[]) => [...new Set(list)];

function touched(result: Save): string[] {
  if (result.kind === "supply") return result.purchases.map((p) => p.productId);
  if (result.kind !== "activity") return [];
  const a = result.activity;
  return a.type === "spray" ? a.spray.items.map((x) => x.productId) : [...(a.stockAb.productId ? [a.stockAb.productId] : []), ...itemsOf(a).map((x) => x.productId)];
}

async function save(ctx: BotContext, fc: FlowCtx, typed: boolean) {
  const s = ctx.session;
  const flow = FLOWS[s.flow!];
  const result = flow.build(fc);
  if (result.kind === "activity") result.activity.rawMessage = s.raw;
  if (result.kind === "problem") result.problem.rawMessage = s.raw;
  const token = await persist(result);
  const summary = typed ? `\n\n${flow.summary(fc).split("\n").slice(1).join("\n")}` : "";
  await reset(ctx, { keepPhotos: true });

  let extra = "";
  if ((result.kind === "supply" || result.kind === "activity") && result.products.length)
    extra += `\n\n🆕 Produk baru: ${result.products.map((p) => p.name).join(", ")}. Semak di dashboard.`;
  if (result.kind === "problem") {
    const seen = similarProblems(result.problem.title, await loadProblems(), result.problem.id);
    if (seen.length)
      extra += `\n\n🔎 Pernah jadi sebelum ni: (Seen before)\n${seen.map((p) => `• ${p.title}\n   💡 ${p.solution || "(tiada penyelesaian dicatat)"}`).join("\n")}`;
  }
  extra += await stockLines(touched(result));
  await ctx.reply(`✅ Disimpan! (Saved.)${summary}${extra}`, { reply_markup: afterSaveKeyboard(token) });
}

// ── Typed messages the AI could read ──────────────────────────────────────

async function saveTyped(ctx: BotContext, text: string) {
  const catalog = await loadCatalog();
  const fc = makeCtx({}, catalog);
  await ctx.replyWithChatAction("typing");
  const entry = await parseLogMessage(text, catalog, fc.today);
  if (!entry) return ctx.reply("Tak faham lagi 😅 Taip \"hi\" untuk butang.\n(Couldn't read that. Send \"hi\" for the buttons.)");

  if (entry.type === "drip" || entry.type === "polybag") {
    const time = entry.time ?? fc.nowTime;
    const period = entry.type === "polybag" ? (entry.period ?? periodOfTime(time)) : undefined;
    const reading = {
      id: randomUUID(),
      kind: entry.type,
      occurredAt: entry.time ? atTime(fc.today, entry.time) : new Date().toISOString(),
      litres: entry.type === "drip" ? entry.litres : undefined,
      minutes: entry.type === "drip" ? entry.minutes : undefined,
      ec: entry.ec,
      ph: entry.ph,
      period,
      rawMessage: text,
    };
    const token = await persist({ kind: "reading", reading });
    const values = [reading.litres !== undefined && `💧 ${formatQty(reading.litres, "L")}`, reading.minutes !== undefined && `⏱️ ${formatQty(reading.minutes, "minit")}`, reading.ec !== undefined && `⚡ EC ${reading.ec}`, reading.ph !== undefined && `🧪 pH ${reading.ph}`]
      .filter(Boolean)
      .join("   ");
    const what = entry.type === "drip" ? "💧 Titisan harian (daily drip)" : `🌱 Polybag ${PERIOD_MALAY[period!].toLowerCase()}`;
    return ctx.reply(`✅ Disimpan: ${what}\n\n${time}  ${values}`, { reply_markup: afterSaveKeyboard(token) });
  }

  if (entry.type === "supply") {
    const made: Product[] = [];
    const purchases: Purchase[] = [];
    const lines: string[] = [];
    const groupId = randomUUID();
    const when = entry.daysAgo ? atTime(addDays(fc.today, -entry.daysAgo), "08:00") : new Date().toISOString();
    for (const item of entry.products) {
      const name = item.name.trim();
      let product = [...catalog.products, ...made].find((p) => p.name.toLowerCase() === name.toLowerCase());
      if (!product) {
        product = { id: randomUUID(), name, category: item.category, unit: item.category === "baja_ab" ? "set" : item.unit === "set" ? "kg" : item.unit };
        made.push(product);
      }
      const qty = item.quantity && item.quantityUnit ? convertQty(item.quantity, item.quantityUnit, product.unit) : undefined;
      if (qty) purchases.push({ id: randomUUID(), productId: product.id, quantity: qty, unit: product.unit, occurredAt: when, groupId, rawMessage: text });
      const ab = product.category === "baja_ab" && qty ? ` (A ${formatQty(qty * AB_SET_KG, "kg")} + B ${formatQty(qty * AB_SET_KG, "kg")})` : "";
      lines.push(`• ${CATEGORY_LABEL[product.category]}: ${product.name}${qty ? ` +${friendlyQty(qty, product.unit)}${ab}` : ""}${made.includes(product) ? " 🆕" : ""}`);
    }
    const token = await persist({ kind: "supply", products: made, purchases });
    const note = purchases.length < entry.products.length ? "\n\n(Ada produk tanpa jumlah: tak masuk stok. Some had no amount.)" : "";
    return ctx.reply(`✅ Main Supplies dicatat: (Logged)\n${lines.join("\n")}${note}${made.length ? "\n\n🆕 = produk baru. Semak jenis & tempoh selamat di dashboard." : ""}`, {
      reply_markup: purchases.length ? afterSaveKeyboard(token) : undefined,
    });
  }

  const flow = FLOWS[entry.type];
  ctx.session = { flow: flow.id, step: 0, draft: prefill(flow, entry.fields, catalog, entry.type === "spray" ? entry.items : []), values: [], raw: text };
  await ctx.reply(`🤖 Saya faham ini ${flow.title}.`);
  await ask(ctx);
}

export function createBot(token: string) {
  const bot = new Bot<BotContext>(token);

  // Only people listed in telegram_users may use the bot. Everyone else gets
  // their own Telegram ID (so it can be added) and is otherwise ignored.
  bot.use(async (ctx, next) => {
    const id = ctx.from?.id;
    if (!id || ctx.chat?.type !== "private") return;
    if (await getTelegramUser(id)) return next();
    if (ctx.message?.text?.startsWith("/start") || ctx.message?.text?.startsWith("/id"))
      await ctx.reply(`Maaf, bot ni untuk keluarga ladang sahaja.\n(Sorry, this bot is private.)\n\nTelegram ID: ${id}`);
  });

  bot.use(session({ initial: (): Session => ({ step: 0, draft: {}, values: [] }), storage: sessionStorage as never, getSessionKey: (ctx) => ctx.from?.id.toString() }));

  const home = async (ctx: BotContext) => {
    await reset(ctx);
    await ctx.reply(HOME_TEXT, { reply_markup: homeKeyboard });
  };
  bot.command(["start", "menu"], home);
  bot.hears(GREETING, home);
  bot.command("id", (ctx) => ctx.reply(`Telegram ID: ${ctx.from?.id}`));
  bot.command(["batal", "cancel"], async (ctx) => {
    await reset(ctx);
    await ctx.reply("Dibatalkan. (Cancelled.) Taip \"hi\" untuk mula semula.");
  });
  bot.command("dashboard", (ctx) => ctx.reply(process.env.APP_URL ?? "Dashboard belum online lagi. (The dashboard isn't deployed yet.)"));

  bot.command("stok", async (ctx) => {
    const { products, purchases, activities } = await loadStockData();
    const sections = CATEGORIES.map((c) => {
      const lines = products
        .filter((p) => p.category === c)
        .map((p) => ({ p, s: stockOf(p, purchases, activities, products) }))
        .filter((r) => r.s.purchases > 0)
        .map(({ p, s }) =>
          s.ab
            ? `• ${p.name}: A ${formatQty(s.ab.aLeftKg, "kg")} · B ${formatQty(s.ab.bLeftKg, "kg")}`
            : `• ${p.name}: baki ${friendlyQty(s.left, p.unit)} (beli ${friendlyQty(s.bought, p.unit)})`,
        );
      return lines.length ? `${CATEGORY_LABEL[c]}\n${lines.join("\n")}` : "";
    }).filter(Boolean);
    await ctx.reply(sections.length ? `📦 STOK (baki)\n\n${sections.join("\n\n")}` : "Belum ada stok dicatat. Taip \"hi\" → 📦 Main Supplies. (No stock yet.)");
  });

  // ── Buttons ──
  bot.callbackQuery("m:home", async (ctx) => {
    await ctx.answerCallbackQuery();
    await home(ctx);
  });
  bot.callbackQuery("m:supply", async (ctx) => {
    await ctx.answerCallbackQuery();
    await ctx.editMessageReplyMarkup();
    await start(ctx, "supply");
  });
  bot.callbackQuery("m:records", async (ctx) => {
    await ctx.answerCallbackQuery();
    await ctx.editMessageText(RECORDS_TEXT, { reply_markup: recordsKeyboard });
  });
  bot.callbackQuery(/^f:(stock_ab|drip|polybag|spray|problem)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    await ctx.editMessageReplyMarkup();
    await start(ctx, ctx.match[1] as FlowId);
  });

  bot.callbackQuery(/^w:(\d+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const s = ctx.session;
    const value = s.values[Number(ctx.match[1])];
    if (!s.flow || value === undefined) return ctx.reply("Butang ni dah tamat. Taip \"hi\" untuk mula semula. (That button has expired.)");
    // Tick buttons (Racun + Foliar): flip the tick and redraw the same message.
    if (FLOWS[s.flow].steps[s.step]?.multi && value !== DONE) {
      const on = (s.draft.picked as string[] | undefined) ?? [];
      s.draft.picked = on.includes(value) ? on.filter((x) => x !== value) : [...on, value];
      s.at = Date.now();
      const q = nextQuestion(s as FlowState, await loadCatalog());
      if (!q) return;
      s.values = q.options.map((o) => o.value);
      return ctx.editMessageText(q.text, { reply_markup: keyboardFor(q.options) });
    }
    await ctx.editMessageReplyMarkup(); // lock in the answer by removing the buttons
    await answer(ctx, value);
  });

  bot.callbackQuery(/^c:(ok|redo|no)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const s = ctx.session;
    if (!s.flow || s.step < FLOWS[s.flow].steps.length) return ctx.reply("Sesi dah tamat. Taip \"hi\" untuk mula semula. (Session ended.)");
    await ctx.editMessageReplyMarkup();
    if (ctx.match[1] === "no") {
      await reset(ctx);
      return ctx.reply("Dibatalkan. (Cancelled.)");
    }
    if (ctx.match[1] === "redo") return start(ctx, s.flow);
    await save(ctx, makeCtx(s.draft, await loadCatalog()), false);
  });

  bot.callbackQuery(/^d:([parm]:.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    await undo(ctx.match[1]);
    return ctx.editMessageText("🗑️ Dipadam. (Deleted.) Taip \"hi\" untuk catat semula.");
  });

  // ── Typed text ──
  bot.on("message:text", async (ctx) => {
    const s = ctx.session;
    const text = ctx.message.text;
    // A pasted form always starts a fresh record (unless it answers the open form question).
    const form = looksLikeStockForm(text)
      ? "stock_ab"
      : looksLikeSprayForm(text)
        ? "spray"
        : looksLikePolybagForm(text)
          ? "polybag"
          : looksLikeDripForm(text)
            ? "drip"
            : undefined;
    const atForm = form && s.flow === form && !isStale(s) && FLOWS[form].steps[s.step]?.key === "form";
    if (form && !atForm) return startWithForm(ctx, form, text);
    if (s.flow) {
      // Answers go to the open question. For a typed-sentence flow, anything that
      // doesn't fit (or an old unfinished flow) is a brand-new message instead.
      if (!isStale(s) && (!s.raw || fitsOpenQuestion(s as FlowState, text, await loadCatalog()))) return answer(ctx, text);
      await reset(ctx);
    }
    await saveTyped(ctx, text);
  });

  // ── Photos: always a Problem ──
  // A photo starts the Problem flow (or is added to the one running).
  // The rest of an album is added quietly.
  bot.on("message:photo", async (ctx) => {
    const best = ctx.message.photo[ctx.message.photo.length - 1];
    if ((best.file_size ?? 0) > 5 * 1024 * 1024) return ctx.reply("Gambar terlalu besar (max 5 MB). (Photo is too large.)");
    await ctx.replyWithChatAction("upload_photo");
    const file = await ctx.api.getFile(best.file_id);
    const res = await fetch(`https://api.telegram.org/file/bot${token}/${file.file_path}`);
    if (!res.ok) throw new Error(`Downloading photo from Telegram: ${res.status}`);
    const photoId = await uploadPhoto(new Uint8Array(await res.arrayBuffer()));

    const s = ctx.session;
    const caption = ctx.message.caption?.trim().slice(0, 300) || undefined;
    if (s.flow !== "problem" || isStale(s)) {
      const dropped = s.flow && !isStale(s);
      await reset(ctx);
      ctx.session = { flow: "problem", step: 0, draft: caption ? { title: caption } : {}, values: [] };
      await ctx.reply(`⚠️ Masalah (Problem)${dropped ? "\n(Catatan tadi dibatalkan. The unfinished entry was cancelled.)" : ""}`);
    }
    const draft = ctx.session.draft;
    draft.photoIds = [...photoIds(draft), photoId];
    if (caption && !draft.title) draft.title = caption;
    const group = ctx.message.media_group_id;
    const quiet = group && draft.group === group;
    draft.group = group;
    if (quiet) {
      ctx.session.at = Date.now();
      return;
    }
    const step = FLOWS.problem.steps[ctx.session.step];
    if (step?.photo) return ask(ctx);
    await ctx.reply(`📷 Gambar ditambah (${photoIds(draft).length}). (Photo added.)`);
  });

  bot.catch(async ({ error, ctx }) => {
    // Swallow errors: returning a 500 to Telegram would make it re-send the same message forever.
    console.error("Bot error:", error);
    await ctx.reply("Alamak, ada masalah. Cuba lagi sekejap. (Something went wrong, please try again.)").catch(() => {});
  });

  return bot;
}
