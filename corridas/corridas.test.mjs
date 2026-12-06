import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const raiz = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(raiz, "index.html"), "utf8");

function extrairSeed(fonte) {
  const inicio = fonte.indexOf("const seed=");
  const abre = fonte.indexOf("[", inicio);
  let nivel = 0;
  for (let i = abre; i < fonte.length; i += 1) {
    if (fonte[i] === "[") nivel += 1;
    else if (fonte[i] === "]") {
      nivel -= 1;
      if (nivel === 0) return JSON.parse(fonte.slice(abre, i + 1));
    }
  }
  throw new Error("seed não encontrado");
}

function toISO(valor) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(valor || "");
  if (!match) return "";
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  const data = new Date(`${iso}T12:00:00Z`);
  return Number.isFinite(data.getTime()) && data.toISOString().slice(0, 10) === iso ? iso : "";
}

function parseKm(distance) {
  return parseFloat(String(distance || "").replace(",", ".")) || 0;
}

const earned = (e) => e.status === "concluido" && e.earned;
const futuras = (e) => e.status === "andamento" || e.status === "previsto";
const agenda = (e) => e.registered && e.status === "previsto" && toISO(e.date);

test("Passos pela Rambla e Aero Run ficam como não concluídas, sem medalha conquistada", () => {
  const seed = extrairSeed(html);
  const rambla = seed.find((e) => e.id === "montevideo");
  const aero = seed.find((e) => e.id === "aero-2026");
  const sesc = seed.find((e) => e.id === "sesc-2026");
  assert.equal(rambla.name, "Passos pela Rambla");
  assert.equal(rambla.status, "naoConcluida");
  assert.equal(rambla.earned, false);
  assert.equal(earned(rambla), false);
  assert.equal(futuras(rambla), false);
  assert.equal(Boolean(agenda(rambla)), false);
  assert.equal(aero.name, "Aero Run");
  assert.equal(aero.status, "naoConcluida");
  assert.equal(aero.earned, false);
  assert.equal(earned(aero), false);
  assert.equal(futuras(aero), false);
  assert.equal(Boolean(agenda(aero)), false);
  assert.equal(sesc.status, "concluido");
  assert.equal(sesc.earned, true);
  assert.equal(earned(sesc), true);
  assert.equal(futuras(sesc), false);
  assert.equal(Boolean(agenda(sesc)), false);
  assert.equal(sesc.registered, true);
  assert.equal(sesc.distance, "5 km");
  assert.equal(sesc.shirt, true);
  assert.equal(sesc.reconstructed, true);
  assert.equal(sesc.medal, "img/sesc-medal.webp");
  assert.equal(sesc.kit, "img/sesc-kit.webp");
  assert.deepEqual(sesc.photos, [
    "img/sesc-corrida-1.jpg",
    "img/sesc-corrida-2.jpg",
    "img/sesc-corrida-3.jpg",
  ]);
  assert.equal(sesc.time, "06:00");
  assert.equal(sesc.location, "Portal da Amazônia");
  assert.equal(sesc.date, "22/11/2026");
  assert.match(sesc.description, /Portal da Amazônia/);
  assert.match(sesc.description, /já na coleção/);
  assert.equal("pace" in sesc || "ritmo" in sesc || "posicao" in sesc || "bib" in sesc, false);
});

test("totais não incluem provas não concluídas nas medalhas, concluídas, previstos nem na agenda", () => {
  const seed = extrairSeed(html);
  const calendario = seed.filter(agenda);
  const km = calendario.reduce((soma, e) => soma + parseKm(e.distance), 0);
  assert.deepEqual(calendario.map((e) => e.id), ["reveillon-2026", "belem-2027", "estacoes-outono-2027", "nb-2027"]);
  assert.equal(calendario.length, 4);
  assert.equal(km, 17);
  assert.equal(calendario.some((e) => e.id === "aero-2026" || e.id === "montevideo" || e.id === "sesc-2026"), false);
  assert.equal(seed.filter((e) => e.status === "concluido").length, 6);
  assert.equal(seed.filter(earned).length, 6);
  assert.equal(seed.filter(futuras).length, 6);
  assert.equal(seed.length, 14);
  assert.equal(seed.filter((e) => e.status === "naoConcluida").length, 2);
});

test("a página reconhece o status naoConcluida e separa a medalha não conquistada", () => {
  assert.match(html, /statusNames=\{[^}]*naoConcluida:'Não concluída'/);
  assert.match(html, /option value="naoConcluida">Não concluída/);
  assert.match(html, /data-filter="naoConcluida"/);
  assert.match(html, /future:all\.filter\(e=>e\.status==='andamento'\|\|e\.status==='previsto'\)\.length/);
  assert.match(html, /e\.status!=='naoConcluida'/);
  assert.match(html, /group\(all\.filter\(e=>e\.status==='naoConcluida'\),'unearned'\)/);
  assert.match(html, /Não conquistada/);
  assert.match(html, /rafael-victoria-calendar-v4/);
  assert.match(html, /rafael-victoria-calendar-v5/);
  assert.match(html, /rafael-victoria-calendar-v6/);
  assert.match(html, /rafael-victoria-calendar-v7/);
  assert.match(html, /rafael-victoria-calendar-v8/);
  assert.equal(html.includes("A imagem não foi invertida nem convertida em pontos."), false);
});

test("buscas dinâmicas, se existirem, usam cache no-store", () => {
  const chamadas = [...html.matchAll(/\bfetch\s*\(/g)];
  for (const chamada of chamadas) {
    const trecho = html.slice(chamada.index, chamada.index + 400);
    assert.match(trecho, /cache:\s*["']no-store["']/);
  }
});

test("a página renderizada mostra os totais e o estado não concluído", async () => {
  const require = createRequire(import.meta.url);
  let JSDOM;
  try {
    JSDOM = require(path.join(raiz, "../ciclismo/node_modules/jsdom")).JSDOM;
  } catch {
    JSDOM = require("jsdom").JSDOM;
  }
  const dom = new JSDOM(html, {
    runScripts: "dangerously",
    url: "https://rafffahell.com.br/corridas/",
    pretendToBeVisual: true,
  });
  const doc = dom.window.document;
  assert.equal(doc.getElementById("total").textContent, "14");
  assert.equal(doc.getElementById("done").textContent, "06");
  assert.equal(doc.getElementById("future").textContent, "06");
  assert.equal(doc.getElementById("medals").textContent, "06");
  assert.equal(doc.getElementById("calendar-summary").textContent, "4 provas · 17 km · inscrições confirmadas");
  const agendaHtml = doc.getElementById("calendar-list").textContent;
  assert.equal(agendaHtml.includes("Aero Run"), false);
  assert.equal(agendaHtml.includes("Passos pela Rambla"), false);
  assert.equal(agendaHtml.includes("Corrida do Sesc"), false);
  assert.equal(agendaHtml.includes("Corrida do Marinheiro"), false);
  assert.equal(agendaHtml.includes("Imaculada"), false);
  assert.equal(agendaHtml.includes("2ª Corrida Réveillon Run 2026"), true);
  assert.equal(agendaHtml.includes("São Paulo/SP"), true);
  assert.equal(agendaHtml.includes("horário a confirmar"), true);
  assert.deepEqual([...doc.querySelectorAll("#calendar-list .calendar-event h3")].map((el) => el.textContent), [
    "2ª Corrida Réveillon Run 2026",
    "Corrida de Belém 2027",
    "Circuito das Estações · Outono 2027",
    "+B RUN · 4ª Edição",
  ]);
  assert.equal(agendaHtml.includes("Circuito das Estações · Outono 2027"), true);
  assert.equal(agendaHtml.includes("Belém/PA"), true);
  assert.equal(agendaHtml.includes("+B RUN · 4ª Edição"), true);
  assert.equal(agendaHtml.includes("+B Run · edição 2027"), false);
  assert.equal(agendaHtml.includes("Shopping Bosque Grão-Pará, Belém/PA"), true);
  assert.equal(agendaHtml.includes("Local a confirmar"), false);
  assert.equal(agendaHtml.includes("06h às 10h"), true);
  const vitrine = doc.getElementById("medal-showcase");
  assert.equal(vitrine.querySelector(".showcase-group.unearned") !== null, true);
  assert.match(vitrine.querySelector(".showcase-group.unearned").textContent, /Passos pela Rambla/);
  assert.match(vitrine.querySelector(".showcase-group.unearned").textContent, /Não conquistada/);
  assert.equal(vitrine.querySelector(".showcase-group.upcoming").textContent.includes("Passos pela Rambla"), false);
  assert.equal(vitrine.querySelector(".showcase-group:not(.upcoming):not(.unearned)").textContent.includes("Passos pela Rambla"), false);
  const cartoes = [...doc.querySelectorAll("#gallery .event")];
  const rambla = cartoes.find((el) => el.querySelector("h3")?.textContent === "Passos pela Rambla");
  const aero = cartoes.find((el) => el.querySelector("h3")?.textContent === "Aero Run");
  const sesc = cartoes.find((el) => el.querySelector("h3")?.textContent === "Corrida do Sesc");
  assert.equal(rambla.querySelector(".badge")?.textContent, "Não concluída");
  assert.equal(aero.querySelector(".badge")?.textContent, "Não concluída");
  assert.equal(aero.textContent.includes("Próxima largada"), false);
  assert.match(aero.textContent, /Não concluída/);
  assert.equal(sesc.querySelector(".badge")?.textContent, "Medalha conquistada");
  assert.equal(sesc.textContent.includes("Camisa em mãos"), true);
  const marinheiro = cartoes.find((el) => el.querySelector("h3")?.textContent === "Corrida do Marinheiro");
  assert.equal(marinheiro.querySelector(".badge")?.textContent, "Medalha conquistada");
  assert.equal(marinheiro.textContent.includes("Camisa em mãos"), true);
  assert.equal(marinheiro.textContent.includes("Uma memória guardada."), true);
  assert.deepEqual([...marinheiro.querySelectorAll(".product-switch button")].map((b) => b.textContent), ["Medalha", "Camisa", "Fotos da corrida"]);
  assert.match(vitrine.querySelector(".showcase-group:not(.upcoming):not(.unearned)").textContent, /Corrida do Marinheiro/);
  const imaculada = cartoes.find((el) => el.querySelector("h3")?.textContent === "1ª Corrida da Imaculada Conceição");
  assert.equal(imaculada.querySelector(".badge")?.textContent, "Medalha conquistada");
  assert.equal(imaculada.textContent.includes("Camisa em mãos"), true);
  assert.equal(imaculada.textContent.includes("Próxima largada"), false);
  assert.deepEqual([...imaculada.querySelectorAll(".product-switch button")].map((b) => b.textContent), ["Medalha", "Camisa"]);
  assert.equal(imaculada.querySelector("img.medal")?.getAttribute("src")?.startsWith("data:image/webp"), true);
  assert.match(vitrine.querySelector(".showcase-group:not(.upcoming):not(.unearned)").textContent, /1ª Corrida da Imaculada Conceição/);
  assert.equal(vitrine.querySelector(".showcase-group.upcoming").textContent.includes("Imaculada"), false);

  const abas = [...sesc.querySelectorAll(".product-switch button")].map((b) => b.textContent);
  assert.deepEqual(abas, ["Medalha", "Camisa", "Fotos da corrida"]);
  assert.equal(sesc.querySelector("img.medal")?.getAttribute("src")?.startsWith("data:image/webp"), true);
  const conquistadas = vitrine.querySelector(".showcase-group:not(.upcoming):not(.unearned)");
  assert.match(conquistadas.textContent, /Corrida do Sesc/);
  assert.match(conquistadas.textContent, /Conquistada/);
  assert.equal(vitrine.querySelector(".showcase-group.upcoming").textContent.includes("Corrida do Sesc"), false);
  assert.equal(rambla.querySelector(".event-visual")?.classList.contains("unearned-art"), true);
  dom.window.close();
});

test("Corrida do Sesc concluída entra na vitrine e usa as fotos reais nas abas", () => {
  const seed = extrairSeed(html);
  const sesc = seed.find((e) => e.id === "sesc-2026");
  assert.equal(sesc.status, "concluido");
  assert.equal(earned(sesc), true);
  assert.equal(sesc.reconstructed, true);
  const inicio = html.indexOf("const ASSETS=");
  const abre = html.indexOf("{", inicio);
  let nivel = 0;
  let assetsJson;
  for (let i = abre; i < html.length; i += 1) {
    if (html[i] === "{") nivel += 1;
    else if (html[i] === "}") {
      nivel -= 1;
      if (nivel === 0) {
        assetsJson = html.slice(abre, i + 1);
        break;
      }
    }
  }
  const assets = JSON.parse(assetsJson);
  for (const path of [sesc.medal, sesc.kit, ...sesc.photos]) {
    assert.equal(typeof assets[path], "string");
    assert.match(assets[path], /^data:image\/(webp|jpeg);base64,/);
  }
  assert.match(html, /rafael-victoria-calendar-v5/);
  assert.match(html, /rafael-victoria-calendar-v6/);
  assert.match(assets[sesc.medal], /^data:image\/webp;base64,/);
  assert.match(assets[sesc.kit], /^data:image\/webp;base64,/);
  assert.match(html, /overrides\['sesc-2026'\]/);
  assert.match(html, /Medalha e camisa em apresentação de catálogo, reconstruídas a partir das fotos dos kits\./);
  assert.match(html, /Camisa em apresentação de catálogo, reconstruída a partir da foto do kit\./);
  assert.match(html, /e\.reconstructed\?\(asset\(e\.medal\)&&asset\(e\.kit\)\?'Medalha e camisa em apresentação de catálogo/);
});

test("+B RUN 4ª Edição entra como prevista com local, horário e inscrição confirmados, sem dados pessoais", () => {
  const seed = extrairSeed(html);
  const prova = seed.find((e) => e.id === "nb-2027");
  assert.equal(prova.name, "+B RUN · 4ª Edição");
  assert.equal(prova.date, "18/04/2027");
  assert.equal(prova.time, "06:00");
  assert.equal(prova.timeEnd, "10:00");
  assert.equal(prova.location, "Shopping Bosque Grão-Pará, Belém/PA");
  assert.equal(prova.distance, "5 km");
  assert.equal(prova.status, "previsto");
  assert.equal(prova.registered, true);
  assert.equal(prova.earned, false);
  assert.equal(prova.type, "presencial");
  assert.equal(prova.shirt, false);
  assert.equal(prova.medal, "");
  assert.equal(prova.kit, "");
  assert.match(prova.description, /Sympla/);
  assert.match(prova.description, /\+B Supermercados/);
  assert.equal(prova.description.includes("pedido"), false);
  assert.equal(prova.description.includes("QR"), false);
  assert.equal("pace" in prova || "ritmo" in prova || "posicao" in prova || "bib" in prova || "pedido" in prova, false);
  assert.equal(seed.filter((e) => e.name.includes("+B RUN") || e.name.includes("+B Run")).length, 2);
  assert.equal(Boolean(agenda(prova)), true);
  assert.equal(futuras(prova), true);
  assert.equal(earned(prova), false);
  assert.match(html, /rafael-victoria-calendar-v7/);
  assert.match(html, /overrides\['nb-2027'\]/);
  assert.match(html, /formatTimeRange/);
  assert.equal(html.includes("Número do pedido"), false);
  assert.equal(html.includes("QR code"), false);
  assert.equal(html.includes("Acessar meu ingresso"), false);
});

test("2ª Corrida Réveillon Run 2026 entra como prevista, só com a inscrição confirmada, sem dados pessoais", () => {
  const seed = extrairSeed(html);
  const prova = seed.find((e) => e.id === "reveillon-2026");
  assert.equal(prova.name, "2ª Corrida Réveillon Run 2026");
  assert.equal(prova.date, "27/12/2026");
  assert.equal(toISO(prova.date), "2026-12-27");
  assert.equal(new Date(`${toISO(prova.date)}T12:00:00Z`).toLocaleDateString("pt-BR", { weekday: "long", timeZone: "UTC" }), "domingo");
  assert.equal(prova.time || "", "");
  assert.equal(prova.timeEnd || "", "");
  assert.equal(prova.location, "Local de largada a confirmar · São Paulo/SP");
  assert.equal(prova.distance, "4 km");
  assert.equal(prova.status, "previsto");
  assert.equal(prova.registered, true);
  assert.equal(prova.earned, false);
  assert.equal(prova.type, "presencial");
  assert.equal(prova.shirt, false);
  assert.equal(prova.medal, "");
  assert.equal(prova.kit, "");
  assert.match(prova.description, /Caminhada de 4 km/);
  assert.match(prova.description, /Inscrição confirmada/);
  assert.match(prova.description, /Kit com camiseta/);
  assert.match(prova.description, /Horário e local de largada a confirmar/);
  assert.equal(prova.description.includes("Victoria"), false);
  assert.equal(prova.description.includes("Rafael e Victoria"), false);
  assert.equal(/pedido|QR|R\$|Pix|pagamento|tamanho/i.test(prova.description), false);
  assert.equal("pace" in prova || "ritmo" in prova || "posicao" in prova || "bib" in prova || "pedido" in prova, false);
  assert.equal(Boolean(agenda(prova)), true);
  assert.equal(futuras(prova), true);
  assert.equal(earned(prova), false);
  const calendario = seed.filter(agenda);
  const ordem = calendario
    .slice()
    .sort((a, b) => toISO(a.date).localeCompare(toISO(b.date)) || (a.time || "").localeCompare(b.time || ""));
  assert.deepEqual(ordem.map((e) => e.id), ["reveillon-2026", "belem-2027", "estacoes-outono-2027", "nb-2027"]);
  assert.equal(html.includes("formatClockLabel"), true);
});

test("Circuito das Estações Outono 2027 entra como prevista, com inscrição confirmada e sem dados pessoais", () => {
  const seed = extrairSeed(html);
  const prova = seed.find((e) => e.id === "estacoes-outono-2027");
  assert.equal(prova.name, "Circuito das Estações · Outono 2027");
  assert.equal(prova.date, "28/03/2027");
  assert.equal(toISO(prova.date), "2027-03-28");
  assert.equal(new Date(`${toISO(prova.date)}T12:00:00Z`).toLocaleDateString("pt-BR", { weekday: "long", timeZone: "UTC" }), "domingo");
  assert.equal(prova.time || "", "");
  assert.equal(prova.timeEnd || "", "");
  assert.equal(prova.location, "Local de largada a confirmar · Belém/PA");
  assert.equal(prova.distance, "5 km");
  assert.equal(prova.status, "previsto");
  assert.equal(prova.registered, true);
  assert.equal(prova.earned, false);
  assert.equal(prova.type, "presencial");
  assert.equal(prova.shirt, false);
  assert.equal(prova.medal, "");
  assert.equal(prova.kit, "");
  assert.match(prova.description, /Etapa Outono/);
  assert.match(prova.description, /Running Land/);
  assert.match(prova.description, /Inscrição confirmada/);
  assert.match(prova.description, /Kit com camiseta/);
  assert.match(prova.description, /Horário e local de largada a confirmar/);
  assert.equal(prova.description.includes("Victoria"), false);
  assert.equal(/pedido|QR|R\$|Pix|pagamento|tamanho/i.test(prova.description), false);
  assert.equal("pace" in prova || "ritmo" in prova || "posicao" in prova || "bib" in prova || "pedido" in prova, false);
  assert.equal(Boolean(agenda(prova)), true);
  assert.equal(futuras(prova), true);
  assert.equal(earned(prova), false);
  const calendario = seed.filter(agenda);
  const ordem = calendario
    .slice()
    .sort((a, b) => toISO(a.date).localeCompare(toISO(b.date)) || (a.time || "").localeCompare(b.time || ""));
  assert.deepEqual(ordem.map((e) => e.id), ["reveillon-2026", "belem-2027", "estacoes-outono-2027", "nb-2027"]);
  assert.match(html, /rafael-victoria-calendar-v8/);
  assert.match(html, /overrides\['estacoes-outono-2027'\]/);
  assert.equal(html.includes("Número do pedido"), false);
  assert.equal(html.includes("QR code"), false);
});

test("19ª Corrida do Marinheiro mostra a camisa em apresentação de catálogo, sem dados pessoais novos", () => {
  const seed = extrairSeed(html);
  const prova = seed.find((e) => e.id === "marinheiro-2026");
  assert.equal(prova.name, "Corrida do Marinheiro");
  assert.equal(prova.date, "05/12/2026");
  assert.equal(prova.time, "17:00");
  assert.equal(prova.location, "Praça Felipe Patroni");
  assert.equal(prova.distance, "3 km");
  assert.equal(prova.status, "concluido");
  assert.equal(prova.registered, true);
  assert.equal(prova.earned, true);
  assert.equal(prova.type, "presencial");
  assert.equal(prova.shirt, true);
  assert.equal(prova.reconstructed, true);
  assert.equal(prova.medal, "img/marinheiro-medal.webp");
  assert.equal(prova.kit, "img/marinheiro-kit.webp");
  assert.match(prova.description, /19ª Corrida do Marinheiro/);
  assert.match(prova.description, /já na coleção/);
  assert.equal(/pedido|QR|R\$|Pix|pagamento|tamanho/i.test(prova.description), false);
  assert.equal("pace" in prova || "ritmo" in prova || "posicao" in prova || "bib" in prova || "pedido" in prova, false);
  assert.equal(Boolean(agenda(prova)), false);
  assert.equal(futuras(prova), false);
  assert.equal(earned(prova), true);
  const inicio = html.indexOf("const ASSETS=");
  const abre = html.indexOf("{", inicio);
  let nivel = 0;
  let assetsJson;
  for (let i = abre; i < html.length; i += 1) {
    if (html[i] === "{") nivel += 1;
    else if (html[i] === "}") {
      nivel -= 1;
      if (nivel === 0) {
        assetsJson = html.slice(abre, i + 1);
        break;
      }
    }
  }
  const assets = JSON.parse(assetsJson);
  assert.match(assets[prova.kit], /^data:image\/webp;base64,/);
  assert.match(html, /rafael-victoria-calendar-v9/);
  assert.match(html, /overrides\['marinheiro-2026'\]/);
  assert.equal(html.includes("Número do pedido"), false);
  assert.equal(html.includes("QR code"), false);
});

test("1ª Corrida da Imaculada Conceição entra como caminhada concluída de Rafael e Samar, com camisa e medalha em catálogo", () => {
  const seed = extrairSeed(html);
  const prova = seed.find((e) => e.id === "imaculada-2026");
  assert.equal(prova.name, "1ª Corrida da Imaculada Conceição");
  assert.equal(prova.date, "06/12/2026");
  assert.equal(new Date(`${toISO(prova.date)}T12:00:00Z`).toLocaleDateString("pt-BR", { weekday: "long", timeZone: "UTC" }), "domingo");
  assert.equal(prova.time, "06:00");
  assert.equal(prova.location, "Paróquia Nossa Senhora da Conceição, Cidade Velha, Belém/PA");
  assert.equal(prova.distance, "3 km");
  assert.equal(prova.status, "concluido");
  assert.equal(prova.registered, true);
  assert.equal(prova.earned, true);
  assert.equal(prova.shirt, true);
  assert.equal(prova.reconstructed, true);
  assert.equal(prova.medal, "img/imaculada-medal.webp");
  assert.equal(prova.kit, "img/imaculada-kit.webp");
  assert.match(prova.description, /Caminhada de 3 km na Cidade Velha/);
  assert.match(prova.description, /medalha dourada envelhecida com a igreja em relevo/);
  assert.match(prova.description, /Rumo aos 80 anos de Paróquia/);
  assert.match(prova.description, /já na coleção/);
  assert.match(prova.description, /Rafael e Samar/);
  assert.equal(prova.description.includes("Victoria"), false);
  assert.equal(/pedido|QR|R\$|Pix|pagamento|tamanho|CPF|telefone|pace|ritmo|colocação|posicao/i.test(prova.description), false);
  assert.equal("pace" in prova || "ritmo" in prova || "posicao" in prova || "bib" in prova || "pedido" in prova, false);
  assert.equal(Boolean(agenda(prova)), false);
  assert.equal(futuras(prova), false);
  assert.equal(earned(prova), true);
  const inicio = html.indexOf("const ASSETS=");
  const abre = html.indexOf("{", inicio);
  let nivel = 0;
  let assetsJson;
  for (let i = abre; i < html.length; i += 1) {
    if (html[i] === "{") nivel += 1;
    else if (html[i] === "}") {
      nivel -= 1;
      if (nivel === 0) { assetsJson = html.slice(abre, i + 1); break; }
    }
  }
  const assets = JSON.parse(assetsJson);
  assert.match(assets[prova.kit], /^data:image\/webp;base64,/);
  assert.match(assets[prova.medal], /^data:image\/webp;base64,/);
  const arquivo = fs.readFileSync(path.join(raiz, prova.medal));
  assert.equal(arquivo.subarray(0, 4).toString("latin1"), "RIFF");
  assert.equal(arquivo.subarray(8, 12).toString("latin1"), "WEBP");
  assert.equal(`data:image/webp;base64,${arquivo.toString("base64")}`, assets[prova.medal]);
  assert.match(html, /rafael-victoria-calendar-v10/);
  assert.match(html, /overrides\['imaculada-2026'\]/);
  assert.match(html, /rafael-victoria-calendar-v13/);
  assert.match(html, /overrides\['imaculada-2026'\]=\{\.\.\.overrides\['imaculada-2026'\],id:'imaculada-2026',status:s\.status,earned:s\.earned,medal:s\.medal/);
});

test("19ª Corrida do Marinheiro entra como concluída, com medalha em catálogo, fora da agenda e sem tempo ou colocação inventados", () => {
  const seed = extrairSeed(html);
  const prova = seed.find((e) => e.id === "marinheiro-2026");
  assert.equal(prova.name, "Corrida do Marinheiro");
  assert.equal(prova.date, "05/12/2026");
  assert.equal(prova.time, "17:00");
  assert.equal(prova.location, "Praça Felipe Patroni");
  assert.equal(prova.distance, "3 km");
  assert.equal(prova.status, "concluido");
  assert.equal(prova.registered, true);
  assert.equal(prova.earned, true);
  assert.equal(prova.shirt, true);
  assert.equal(prova.reconstructed, true);
  assert.equal(prova.medal, "img/marinheiro-medal.webp");
  assert.equal(prova.kit, "img/marinheiro-kit.webp");
  assert.match(prova.description, /3 km na Praça Felipe Patroni/);
  assert.match(prova.description, /medalha dourada com âncora e Popeye/);
  assert.match(prova.description, /já na coleção/);
  assert.equal(/pedido|QR|R\$|Pix|pagamento|tamanho|pace|ritmo|colocação|posicao/i.test(prova.description), false);
  assert.equal("pace" in prova || "ritmo" in prova || "posicao" in prova || "bib" in prova || "pedido" in prova, false);
  assert.equal(Boolean(agenda(prova)), false);
  assert.equal(futuras(prova), false);
  assert.equal(earned(prova), true);
  assert.equal(seed.filter((e) => e.status === "concluido").length, 6);
  assert.equal(seed.filter(earned).length, 6);
  assert.equal(seed.filter(futuras).length, 6);
  assert.deepEqual(seed.filter(agenda).map((e) => e.id), ["reveillon-2026", "belem-2027", "estacoes-outono-2027", "nb-2027"]);
  const inicio = html.indexOf("const ASSETS=");
  const abre = html.indexOf("{", inicio);
  let nivel = 0;
  let assetsJson;
  for (let i = abre; i < html.length; i += 1) {
    if (html[i] === "{") nivel += 1;
    else if (html[i] === "}") {
      nivel -= 1;
      if (nivel === 0) { assetsJson = html.slice(abre, i + 1); break; }
    }
  }
  const assets = JSON.parse(assetsJson);
  assert.match(assets[prova.medal], /^data:image\/webp;base64,/);
  assert.match(assets[prova.kit], /^data:image\/webp;base64,/);
  assert.match(html, /rafael-victoria-calendar-v11/);
  assert.match(html, /earned:s\.earned,medal:s\.medal/);
});

test("19ª Corrida do Marinheiro ganha foto de prova na aba já existente, sem números de peito nem mudança na descrição", () => {
  const seed = extrairSeed(html);
  const prova = seed.find((e) => e.id === "marinheiro-2026");
  assert.deepEqual(prova.photos, ["img/marinheiro-foto.webp", "img/marinheiro-foto-2.webp", "img/marinheiro-foto-3.webp"]);
  assert.equal(prova.description, "3 km na Praça Felipe Patroni. Camisa cinza clara com estampa azul e medalha dourada com âncora e Popeye da 19ª Corrida do Marinheiro, já na coleção.");
  assert.equal(prova.status, "concluido");
  assert.equal(prova.earned, true);
  assert.equal(prova.medal, "img/marinheiro-medal.webp");
  assert.equal(prova.kit, "img/marinheiro-kit.webp");
  assert.equal(html.includes("0380"), false);
  assert.equal(html.includes("0378"), false);
  assert.equal(/pedido|QR|R\$|Pix|pagamento|tamanho/i.test(prova.description), false);
  const inicio = html.indexOf("const ASSETS=");
  const abre = html.indexOf("{", inicio);
  let nivel = 0;
  let assetsJson;
  for (let i = abre; i < html.length; i += 1) {
    if (html[i] === "{") nivel += 1;
    else if (html[i] === "}") {
      nivel -= 1;
      if (nivel === 0) { assetsJson = html.slice(abre, i + 1); break; }
    }
  }
  const assets = JSON.parse(assetsJson);
  assert.match(assets[prova.photos[0]], /^data:image\/webp;base64,/);
  assert.equal(assets[prova.photos[0]].includes("0380"), false);
  assert.equal(assets[prova.photos[0]].includes("0378"), false);
  assert.match(html, /rafael-victoria-calendar-v12/);
  assert.match(html, /overrides\['marinheiro-2026'\]=\{\.\.\.overrides\['marinheiro-2026'\],id:'marinheiro-2026',photos:s\.photos\}/);
  assert.match(html, /data-product="photos"/);
  assert.match(html, />Fotos da corrida</);
});

test("foto do Marinheiro é um WebP limpo (sem EXIF/XMP/ICC), 960x1280, igual ao arquivo em disco e sem peitorais verdes por construção", () => {
  const seed = extrairSeed(html);
  const prova = seed.find((e) => e.id === "marinheiro-2026");
  const inicio = html.indexOf("const ASSETS=");
  const abre = html.indexOf("{", inicio);
  let nivel = 0;
  let assetsJson;
  for (let i = abre; i < html.length; i += 1) {
    if (html[i] === "{") nivel += 1;
    else if (html[i] === "}") {
      nivel -= 1;
      if (nivel === 0) { assetsJson = html.slice(abre, i + 1); break; }
    }
  }
  const inline = Buffer.from(JSON.parse(assetsJson)[prova.photos[0]].split(",")[1], "base64");
  const emDisco = fs.readFileSync(path.join(raiz, "img/marinheiro-foto.webp"));
  assert.equal(Buffer.compare(inline, emDisco), 0);
  assert.equal(inline.toString("ascii", 0, 4), "RIFF");
  assert.equal(inline.toString("ascii", 8, 12), "WEBP");
  assert.equal(inline.readUInt32LE(4) + 8, inline.length);
  const chunks = [];
  for (let off = 12; off + 8 <= inline.length;) {
    const tipo = inline.toString("ascii", off, off + 4);
    const tam = inline.readUInt32LE(off + 4);
    chunks.push(tipo);
    if (tipo === "VP8 ") {
      assert.equal(inline.readUInt16LE(off + 8 + 6) & 0x3fff, 960);
      assert.equal(inline.readUInt16LE(off + 8 + 8) & 0x3fff, 1280);
    }
    off += 8 + tam + (tam % 2);
  }
  assert.deepEqual(chunks, ["VP8 "]);
  for (const proibido of ["EXIF", "XMP ", "ICCP"]) assert.equal(chunks.includes(proibido), false);
  assert.ok(inline.length < 150 * 1024);
});

test("duas novas fotos do Marinheiro entram no campo photos, sem peitorais, como WebP limpo, e a migration v14 as aplica sem tirar a foto anterior", () => {
  const seed = extrairSeed(html);
  const prova = seed.find((e) => e.id === "marinheiro-2026");
  assert.equal(prova.photos[0], "img/marinheiro-foto.webp");
  assert.equal(prova.photos.length, 3);
  assert.equal(prova.description, "3 km na Praça Felipe Patroni. Camisa cinza clara com estampa azul e medalha dourada com âncora e Popeye da 19ª Corrida do Marinheiro, já na coleção.");
  const inicio = html.indexOf("const ASSETS=");
  const abre = html.indexOf("{", inicio);
  let nivel = 0;
  let assetsJson;
  for (let i = abre; i < html.length; i += 1) {
    if (html[i] === "{") nivel += 1;
    else if (html[i] === "}") {
      nivel -= 1;
      if (nivel === 0) { assetsJson = html.slice(abre, i + 1); break; }
    }
  }
  const assets = JSON.parse(assetsJson);
  const alturas = { "img/marinheiro-foto-2.webp": 1440, "img/marinheiro-foto-3.webp": 1438 };
  for (const [caminho, altura] of Object.entries(alturas)) {
    assert.ok(prova.photos.includes(caminho));
    assert.match(assets[caminho], /^data:image\/webp;base64,/);
    const inline = Buffer.from(assets[caminho].split(",")[1], "base64");
    const emDisco = fs.readFileSync(path.join(raiz, caminho));
    assert.equal(Buffer.compare(inline, emDisco), 0);
    assert.equal(inline.toString("ascii", 0, 4), "RIFF");
    assert.equal(inline.toString("ascii", 8, 12), "WEBP");
    assert.equal(inline.readUInt32LE(4) + 8, inline.length);
    const chunks = [];
    for (let off = 12; off + 8 <= inline.length;) {
      const tipo = inline.toString("ascii", off, off + 4);
      const tam = inline.readUInt32LE(off + 4);
      chunks.push(tipo);
      if (tipo === "VP8 ") {
        assert.equal(inline.readUInt16LE(off + 8 + 6) & 0x3fff, 960);
        assert.equal(inline.readUInt16LE(off + 8 + 8) & 0x3fff, altura);
      }
      off += 8 + tam + (tam % 2);
    }
    assert.deepEqual(chunks, ["VP8 "]);
    assert.ok(inline.length < 150 * 1024);
  }
  assert.equal(html.includes("0380"), false);
  assert.equal(html.includes("0378"), false);
  assert.match(html, /rafael-victoria-calendar-v14/);
  assert.match(html, /revision='rafael-victoria-calendar-v14'[^]*?overrides\['marinheiro-2026'\]=\{\.\.\.overrides\['marinheiro-2026'\],id:'marinheiro-2026',photos:s\.photos\}/);
});
