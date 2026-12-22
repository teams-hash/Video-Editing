// My looks: choose a caption or voice look, or make your own with a live picture of it.
const NEW_CAPTION = { font: "Poppins ExtraBold", size: 80, y: 0.72, color: "#FFFFFF", active: "#FFC52E", emphasis: "#FFC52E", outline: 5, outlineColor: "#000000", shadow: 3, uppercase: false, stripPunct: true, maxWords: 4, dim: 0, pop: true };
const NEW_VOICE = { noise: 12, warmth: 1.5, boxy: 2.5, clarity: 2.5, hiss: 0.4, even: 3.5 };
const WORDS = "this is how your captions will look on screen every day".split(" ");

export function myLooksPage(X) {
  const { $, el, api, toast, safe, sendOp } = X; let form = null;
  const btn = (label, cls, f) => { const b = el("button", cls, label); b.onclick = safe(f); return b; };
  const field = (label, i) => { const l = el("label", "f"); l.append(el("span", "", label), i); return l; };

  function edit(kind, name) {
    const all = X.lib[kind], from = name && all[name], was = from?.mine ? name : null, v = kind === "captions" ? { ...NEW_CAPTION, ...from } : { ...NEW_VOICE, ...from?.settings }, box = $("#lookform"), f = el("div", "fields"), side = el("div");
    const title = el("input"); title.type = "text"; title.maxLength = 32; title.value = was || ""; title.placeholder = "Name of your look";
    let i = 0; const pic = el("div", "lookpic"), cap = el("div");
    const draw = () => { if (kind !== "captions") return; const k = 216 / 1080, n = Math.max(1, v.maxWords), g = WORDS.slice(0, n), on = i % g.length, L = [[]]; for (const [j, w] of g.entries()) { const t = v.uppercase ? w.toUpperCase() : w; if (L.at(-1).length && (L.at(-1).map((x) => x[0]).join(" ") + t).length * v.size * 0.56 > 880) L.push([]); L.at(-1).push([t, j]); }
      Object.assign(cap.style, { top: v.y * 100 + "%", font: `${v.size * k}px/1.2 "${v.font}"`, webkitTextStroke: `${v.outline * 2 * k}px ${v.outlineColor}`, textShadow: v.shadow ? `${v.shadow * k}px ${v.shadow * k}px 0 #000a` : "none" });
      cap.replaceChildren(...L.map((l) => { const d = document.createElement("span"); d.style.display = "block"; d.append(...l.flatMap(([t, j]) => { const s = el("span", "", t); s.style.color = j === on ? v.active : v.color; if (v.dim && j > on) s.style.opacity = 0; return [s, " "]; })); return d; })); };
    const range = (label, key, lo, hi, step, show = (x) => x) => { const w = el("span", "sl"), r = el("input"), o = el("output", "", String(show(v[key]))); Object.assign(r, { type: "range", min: lo, max: hi, step, value: v[key] }); r.oninput = () => { v[key] = +r.value; o.textContent = show(v[key]); draw(); }; w.append(r, o); f.append(field(label, w)); };
    const color = (label, key) => { const c = el("input"); c.type = "color"; c.value = v[key]; c.oninput = () => { v[key] = c.value.toUpperCase(); draw(); }; f.append(field(label, c)); };
    const check = (label, key) => { const c = el("input"); c.type = "checkbox"; c.checked = !!v[key]; c.onchange = () => { v[key] = c.checked; draw(); }; f.append(field(label, c)); };
    f.append(field("Name", title));
    if (kind === "captions") {
      const s = el("select"); for (const n of Object.keys(X.lib.fonts)) { const o = el("option", "", n); o.value = n; o.selected = n === v.font; s.append(o); } s.onchange = () => { v.font = s.value; draw(); }; f.append(field("Font", s));
      range("Size", "size", 30, 200, 2); range("Height on screen", "y", 0.15, 0.85, 0.01, (x) => `${Math.round(x * 100)}%`); range("Words at a time", "maxWords", 1, 10, 1); range("Outline", "outline", 0, 14, 0.5); range("Shadow", "shadow", 0, 14, 0.5);
      color("Text colour", "color"); color("Spoken word", "active"); color("Key words", "emphasis"); color("Outline colour", "outlineColor"); check("ALL CAPS", "uppercase"); check("Words pop in", "pop"); check("Hide commas and stops", "stripPunct"); check("Show words only when spoken", "dim");
    } else { range("Remove noise", "noise", 0, 30, 1); range("Warmth", "warmth", -6, 6, 0.5); range("Less boxy", "boxy", 0, 6, 0.5); range("Clarity", "clarity", -4, 6, 0.5); range("Softer S sounds", "hiss", 0, 1, 0.05, (x) => `${Math.round(x * 100)}%`); range("Even volume", "even", 1, 6, 0.5, (x) => `${x}:1`); }
    const save = async (use) => { const r = await api("look", { kind, name: title.value, look: v, was }); await X.reload(); const used = use && await sendOp(kind === "captions" ? { op: "caption.on", preset: r.name } : { op: "voice.set", preset: r.name }); close(); if (use && !used) return toast(`${r.name} is saved, but it could not be applied to this video`); toast(use ? `${r.name} is saved and in use` : `${r.name} is saved`); };
    const row = el("div", "row"); if (X.S) row.append(btn("Save and use", "gold", () => save(true))); row.append(btn("Save", X.S ? "" : "gold", () => save(false)), btn("Cancel", "", close));
    if (was) { let sure = false; const d = btn("Delete", "", async () => { if (!sure) { sure = true; d.textContent = "Delete for good?"; return; } await api("look", { remove: true, kind, name: was }); await X.reload(); close(); toast(`${was} is deleted. Videos that use it keep it.`); }); row.append(d); }
    side.append(el("h3", "", was ? `Edit ${was}` : kind === "captions" ? "Create a caption style" : "Create a voice look"), f, row); if (kind === "voices") side.append(el("p", "hint", "Press Save and use, then play the video to hear it."));
    box.className = "glass" + (kind === "voices" ? " v" : ""); box.replaceChildren(); if (kind === "captions") { pic.innerHTML = '<svg viewBox="0 0 90 160" aria-hidden="true"><g fill="#4b343c"><circle cx="45" cy="66" r="15"/><path d="M10 160v-34c0-22 14-34 35-34s35 12 35 34v34z"/></g></svg>'; pic.append(cap); box.append(pic); } box.append(side); box.hidden = false; draw(); title.focus();
    clearInterval(form); form = kind === "captions" ? setInterval(() => { i++; draw(); }, 450) : null; box.scrollIntoView({ block: "nearest" });
  }
  function close() { clearInterval(form); form = null; $("#lookform").hidden = true; render(); }
  const make = (kind, title, note) => { const b = btn("", "make", () => edit(kind)); b.append(el("b", "", "＋ " + title), el("small", "", note)); return b; };
  const card = (b, kind, n) => { const d = el("div", "lk"); d.append(b); if (X.lib[kind][n].mine) d.append(btn("Edit", "ed", () => edit(kind, n))); return d; };
  const same = (st, s) => Object.keys(s).every((k) => k === "mine" || st[k] === s[k]);

  function render() {
    const cur = X.S?.project, lib = X.lib; $("#lookhint").textContent = cur ? "" : "Open a project to use these.";
    $("#capsets").replaceChildren(...Object.entries(lib.captions).map(([n, s]) => { const b = el("button", cur?.captions.enabled && same(cur.captions.style, s) ? "on" : ""), x = el("span", "samp"); x.style.fontFamily = `"${s.font}"`; const a = el("span", "", s.uppercase ? "THIS " : "This "), c = el("span", "", s.uppercase ? "WORD" : "word"); a.style.color = s.color; c.style.color = s.active; x.style.webkitTextStroke = `${Math.min(4, s.outline)}px ${s.outlineColor}`; x.append(a, c); b.append(x, n, el("small", "", `${s.font}, up to ${s.maxWords} word${s.maxWords > 1 ? "s" : ""}`)); b.disabled = !cur; b.onclick = () => sendOp({ op: "caption.on", preset: n }); return card(b, "captions", n); }), make("captions", "Create my own", "Your font, colours, size and place"));
    $("#voices").replaceChildren(...Object.entries(lib.voices).map(([n, v]) => { const b = el("button", cur?.audio.voice.preset === n ? "on" : "", n); b.append(el("small", "", v.note)); b.disabled = !cur; b.onclick = () => sendOp({ op: "voice.set", preset: n }); return card(b, "voices", n); }), make("voices", "Create my own", "Noise, warmth, clarity and volume"));
  }
  return render;
}
