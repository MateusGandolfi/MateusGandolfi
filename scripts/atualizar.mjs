// Desenha imagens/numeros.svg e imagens/numeros-celular.svg. Roda todo dia pelo GitHub Actions.
import { readFile, writeFile } from "node:fs/promises";

const USUARIO = "MateusGandolfi";
const NASCIMENTO = { ano: 2005, mes: 12, dia: 13 };

const [ano, mes, dia] = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date(process.env.HOJE ?? Date.now())).split("-").map(Number);
const jaFez = mes > NASCIMENTO.mes || (mes === NASCIMENTO.mes && dia >= NASCIMENTO.dia);
const idade = ano - NASCIMENTO.ano - (jaFez ? 0 : 1);

async function buscar() {
  if (process.env.DADOS) return JSON.parse(await readFile(process.env.DADOS, "utf8"));
  const resposta = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, "user-agent": USUARIO },
    body: JSON.stringify({
      query: `{ user(login: "${USUARIO}") {
        createdAt
        contributionsCollection { contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } } }
        repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
          totalCount
          nodes { languages(first: 10, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name color } } } }
        }
      } }`,
    }),
  });
  const { data, errors } = await resposta.json();
  if (!data?.user) throw new Error(`O GitHub não devolveu os números: ${JSON.stringify(errors ?? resposta.status)}`);
  return data.user;
}

const dados = await buscar();
const { totalContributions, weeks } = dados.contributionsCollection.contributionCalendar;
const semanas = weeks.map((s) => s.contributionDays);
const ativos = semanas.flat().filter((d) => d.contributionCount > 0).length;

const tamanhos = new Map();
for (const { languages } of dados.repositories.nodes)
  for (const { size, node } of languages.edges) tamanhos.set(node.name, { cor: node.color ?? "#a8a0bd", bytes: (tamanhos.get(node.name)?.bytes ?? 0) + size });
const total = [...tamanhos.values()].reduce((n, l) => n + l.bytes, 0) || 1;
const linguagens = [...tamanhos].map(([nome, l]) => ({ nome, cor: l.cor, parte: l.bytes / total })).sort((a, b) => b.parte - a.parte).slice(0, 5);

const numero = (n) => n.toLocaleString("pt-BR");
const porcento = (n) => `${(n * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
const plural = (n, um, varios) => (n === 1 ? um : varios);
const TONS = ["#241f35", "#4a2d80", "#6d3fbf", "#9b5cff", "#c9a6ff"];
const maior = Math.max(1, ...semanas.flat().map((d) => d.contributionCount));
const tom = (n) => (n === 0 ? TONS[0] : TONS[Math.min(4, 1 + Math.floor((Math.sqrt(n) / Math.sqrt(maior)) * 3.999))]);

function desenhar({ largura, colunas, ultimas, celula, letra, colunasDaLegenda }) {
  const margem = 44;
  const util = largura - margem * 2;
  const partes = [];
  const texto = (x, y, t, extra) => partes.push(`<text x="${x}" y="${y}" ${extra}>${t}</text>`);

  const cartoes = [
    [idade, "anos"],
    [numero(totalContributions), `${plural(totalContributions, "contribuição", "contribuições")} em 1 ano`],
    [numero(ativos), `${plural(ativos, "dia", "dias")} com código`],
    [numero(dados.repositories.totalCount), "projetos públicos"],
  ];
  let y = margem;
  cartoes.forEach(([valor, nome], i) => {
    const x = margem + (i % colunas) * (util / colunas);
    const topo = margem + Math.floor(i / colunas) * 112;
    texto(x, topo + 44, valor, `class="n"`);
    texto(x, topo + 44 + letra + 12, nome, `class="r"`);
    y = topo + 44 + letra + 12;
  });

  y += 44;
  const visiveis = semanas.slice(-ultimas);
  const passo = util / visiveis.length;
  const lado = passo - celula;
  visiveis.forEach((dias, c) => {
    const quadrados = dias.map((d) => {
      const linha = new Date(`${d.date}T12:00:00Z`).getUTCDay();
      return `<rect x="${(margem + c * passo).toFixed(1)}" y="${(y + linha * passo).toFixed(1)}" width="${lado.toFixed(1)}" height="${lado.toFixed(1)}" rx="${(lado * 0.3).toFixed(1)}" fill="${tom(d.contributionCount)}"/>`;
    });
    partes.push(`<g class="c" style="animation-delay:${c * 14}ms">${quadrados.join("")}</g>`);
  });
  y += passo * 7 + 36;

  let x = margem;
  const soma = linguagens.reduce((n, l) => n + l.parte, 0) || 1;
  partes.push(`<clipPath id="b"><rect x="${margem}" y="${y}" width="${util}" height="14" rx="7"/></clipPath><g clip-path="url(#b)">`);
  for (const l of linguagens) {
    const w = (l.parte / soma) * util;
    partes.push(`<rect x="${x.toFixed(1)}" y="${y}" width="${(w + 1).toFixed(1)}" height="14" fill="${l.cor}"/>`);
    x += w;
  }
  partes.push("</g>");
  y += 14 + 18 + letra;
  linguagens.forEach((l, i) => {
    const lx = margem + (i % colunasDaLegenda) * (util / colunasDaLegenda);
    const ly = y + Math.floor(i / colunasDaLegenda) * (letra + 16);
    partes.push(`<circle cx="${lx + 6}" cy="${ly - letra * 0.35}" r="6" fill="${l.cor}"/>`);
    texto(lx + 20, ly, `${l.nome} <tspan fill="#a8a0bd">${porcento(l.parte)}</tspan>`, `class="l"`);
  });
  y += (Math.ceil(linguagens.length / colunasDaLegenda) - 1) * (letra + 16) + margem;

  const altura = Math.round(y);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="${altura}" viewBox="0 0 ${largura} ${altura}" role="img" aria-label="${cartoes.map((c) => c.join(" ")).join(", ")}">
<style>
text{font-family:"Segoe UI",system-ui,-apple-system,Helvetica,Arial,sans-serif;fill:#f2eff9}
.n{font-size:52px;font-weight:800;letter-spacing:-1.5px}
.r{font-size:${letra}px;fill:#a8a0bd}
.l{font-size:${letra}px;font-weight:600}
@media (prefers-reduced-motion:no-preference){.c{animation:c 500ms ease-out backwards}@keyframes c{from{opacity:0;transform:translateY(10px)}}}
</style>
<rect x="1" y="1" width="${largura - 2}" height="${altura - 2}" rx="32" fill="#16131f" stroke="#3a3255" stroke-width="2"/>
${partes.join("\n")}
</svg>
`;
}

await writeFile("imagens/numeros.svg", desenhar({ largura: 1000, colunas: 4, ultimas: 53, celula: 3.5, letra: 19, colunasDaLegenda: 5 }));
await writeFile("imagens/numeros-celular.svg", desenhar({ largura: 520, colunas: 2, ultimas: 26, celula: 4, letra: 21, colunasDaLegenda: 2 }));
console.log(`${idade} anos, ${totalContributions} contribuições, ${ativos} dias, ${dados.repositories.totalCount} projetos`);
