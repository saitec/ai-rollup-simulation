// The whole economy of the pitch run: pure, deterministic, no rendering.
// Money is in $M a year. Ranges marked (deck) come from ShopOS's own decks; everything else is game tuning.

export const RULES = {
  buyMultiple: 1.2, // studios are bought at 1.1-1.35x revenue (deck)
  upfrontShare: 0.5, // about six months of revenue in cash upfront (deck)
  baseMargin: 0.15, // services baseline 10-20% (deck)
  agencyMultiple: 1.3,
  softwareMultiple: 15, // AI roll-ups priced 15-21x (deck)
  maxMultiple: 21,
};

export const STUDIOS = {
  loud: { id: 'loud', name: 'Loud Pixel', craft: 'Big campaign films', rev: 3.0, tone: '#ff8176',
    filters: { retainers: false, churn: false, workflows: false, founder: false, data: false } },
  tidy: { id: 'tidy', name: 'Tidy Frame', craft: 'Always-on social', rev: 1.6, tone: '#52a9fe',
    filters: { retainers: true, churn: true, workflows: true, founder: true, data: true } },
  copy: { id: 'copy', name: 'North Copy', craft: 'Copy and scripts', rev: 1.2, tone: '#ffdc4f',
    filters: { retainers: true, churn: true, workflows: true, founder: true, data: true } },
  reel: { id: 'reel', name: 'Reel Room', craft: 'Video edits', rev: 1.0, tone: '#7fe39b' },
  shelf: { id: 'shelf', name: 'Shelf Light', craft: 'Catalog shoots', rev: 0.9, tone: '#ffb1c8' },
};

export const FILTERS = [
  ['retainers', 'Retainers', 'Revenue that repeats'],
  ['churn', 'Low churn', 'Clients who stay'],
  ['workflows', 'Similar workflows', 'So the OS reuses'],
  ['founder', 'Committed founder', 'Wants to stay on'],
  ['data', 'Fixable data', "Messy is fine, missing isn't"],
];

export function newGame() {
  return {
    step: 0,
    cash: 6.0, // equity in the bank to start
    debt: false,
    covenant: false,
    studios: [], // { id, name, rev, onOS }
    memory: 0, // 0-5
    front: 0, // share of revenue sold through one ShopOS front
    outcome: 0, // share of revenue priced on outcomes
    marginCost: 0, // margin won by cutting cost: copied within two years
    marginRev: 0, // margin won by selling more: it stays
    dip: 0,
    founderLeft: false,
    mandate: false,
    dataMissing: false,
    epilogue: false,
    choices: [],
    notes: [], // { good, text } lines for the end card
  };
}

const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);

export function metrics(s) {
  const arr = sum(s.studios, (x) => x.rev);
  const os = s.studios.length ? s.studios.filter((x) => x.onOS).length / s.studios.length : 0;
  const margin = Math.max(0, RULES.baseMargin + s.marginCost + s.marginRev - s.dip);
  // under a tripped covenant the lender takes an action every month, so less of the integration lands
  const centrality = ((s.front + os + s.memory / 5 + s.outcome) / 4) * (s.covenant ? 0.75 : 1);
  let multiple = RULES.agencyMultiple + (RULES.softwareMultiple - RULES.agencyMultiple) * centrality;
  // the top of the range only for a company that is central and still growing
  if (centrality > 0.85) multiple += ((centrality - 0.85) / 0.15) * (RULES.maxMultiple - RULES.softwareMultiple);
  multiple = Math.min(RULES.maxMultiple, multiple);
  return { arr, os, margin, centrality, multiple, value: arr * multiple, familyValue: arr * RULES.agencyMultiple };
}

function join(s, id, { onOS = false } = {}) {
  const st = STUDIOS[id];
  s.studios.push({ id, name: st.name, rev: st.rev, onOS });
}

// Each decision: apply(state, good) changes the state and returns what happened
export const DECISIONS = [
  {
    key: 'stair',
    apply(s, good) {
      if (!good) {
        s.cash -= 0.5;
        s.notes.push({ good: false, text: 'Rebuilt a product. It got copied again, faster.' });
      } else s.notes.push({ good: true, text: 'Stopped selling tools. Started owning the work.' });
    },
  },
  {
    key: 'filters',
    apply(s, good) {
      s.target = good ? 'tidy' : 'loud';
      if (!good) s.dataMissing = true;
    },
  },
  {
    key: 'deal',
    apply(s, good) {
      const ids = s.target === 'tidy' ? ['tidy', 'copy'] : ['loud'];
      for (const id of ids) {
        const rev = STUDIOS[id].rev;
        const price = rev * RULES.buyMultiple;
        s.cash -= good ? rev * RULES.upfrontShare : price;
        join(s, id);
      }
      if (!good) {
        s.founderLeft = true;
        s.notes.push({ good: false, text: 'Paid all cash. The founder took the money and left.' });
      } else s.notes.push({ good: true, text: 'Bought a majority at about 1.2x. Founders kept real equity.' });
      if (s.target === 'loud') {
        // project revenue ends when the projects do
        s.studios[0].rev = 1.1;
        s.notes.push({ good: false, text: 'Bought the biggest studio. Its revenue was one-off projects.' });
      } else s.notes.push({ good: true, text: 'Bought on retainers, not size.' });
    },
  },
  {
    key: 'funding',
    apply(s, good) {
      if (good) s.cash += 2.0;
      else {
        s.cash += 4.0;
        s.debt = true;
      }
    },
  },
  {
    key: 'playbook',
    apply(s, good) {
      s.dip = 0.05; // the plug-in month always costs some margin
      if (s.debt) {
        s.covenant = true;
        s.notes.push({ good: false, text: 'Took debt. The covenant tripped in the plug-in month.' });
      }
      if (good) {
        // engineers get a vote: a studio whose workflows don't match ours never really runs on the OS
        for (const x of s.studios) x.onOS = STUDIOS[x.id].filters?.workflows !== false;
        s.memory += s.dataMissing ? 1 : 2;
        s.marginCost += 0.2;
        s.notes.push({ good: true, text: 'Met every client first, then moved the engineer in.' });
      } else {
        s.mandate = true;
        s.studios.forEach((x, i) => (x.onOS = i % 2 === 1));
        s.studios[0].rev -= 0.3;
        s.memory += s.dataMissing ? 0 : 1;
        s.marginCost += 0.08;
        s.notes.push({ good: false, text: 'Mandated the OS on day one. A client walked.' });
      }
    },
  },
  {
    key: 'pitch',
    apply(s, good) {
      s.dip = 0;
      const lead = s.studios[0];
      if (good) {
        lead.rev += 0.8;
        s.outcome = 0.8;
        s.marginRev += 0.1;
        s.notes.push({ good: true, text: 'Sold faster and more, and owned the number.' });
      } else {
        lead.rev += 0.2;
        s.outcome = 0.1;
        s.marginRev -= 0.1;
        s.notes.push({ good: false, text: 'Sold cheaper. Gave the AI margin to the client.' });
      }
    },
  },
  {
    key: 'front',
    apply(s, good) {
      if (good) {
        s.front = 0.9;
        s.memory += s.dataMissing ? 0 : 1;
        s.notes.push({ good: true, text: 'Brands buy from one front. One memory per brand.' });
      } else {
        s.front = 0.1;
        s.notes.push({ good: false, text: 'Every studio kept its own contracts.' });
      }
    },
  },
  {
    key: 'grow',
    apply(s, good) {
      if (good) {
        // the brand rolls into a sister studio, and memory already knows its taste
        const sister = s.studios[1] ?? s.studios[0];
        sister.rev += 0.9;
        s.memory += s.dataMissing ? 0 : 1;
        s.notes.push({ good: true, text: 'Cross-sold a brand. Memory already knew its taste.' });
      } else {
        const before = s.studios.length;
        const arrBefore = sum(s.studios, (x) => x.rev);
        for (const id of ['reel', 'shelf', 'loud', 'tidy']) {
          if (s.studios.some((x) => x.id === id)) continue;
          if (s.studios.length - before >= 3) break;
          s.cash -= STUDIOS[id].rev * RULES.upfrontShare;
          join(s, id);
        }
        const share = arrBefore / sum(s.studios, (x) => x.rev);
        s.front *= share;
        s.outcome *= share;
        s.notes.push({ good: false, text: `Bought ${s.studios.length - before} more studios and integrated none.` });
      }
      s.memory = Math.min(5, s.memory);
    },
  },
];

// two years on: cost wins get copied, revenue wins stay, memory keeps learning where the OS is in place
export function epilogue(s) {
  s.epilogue = true;
  s.marginCost /= 2;
  if (metrics(s).os >= 0.8 && !s.dataMissing) s.memory = Math.min(5, s.memory + 1);
  return s;
}

export function decide(s, index, good) {
  DECISIONS[index].apply(s, good);
  s.choices.push(good);
  s.step = index + 1;
  return s;
}

export function ending(s) {
  const m = metrics(s);
  if (s.founderLeft && s.mandate) return 'empty';
  if (s.covenant) return 'covenant';
  if (m.centrality < 0.6) return 'family';
  return 'collective';
}

// plays a whole run headless from a list of choices (true = the roll-up move)
export function run(choices) {
  const s = newGame();
  choices.forEach((good, i) => decide(s, i, good));
  epilogue(s);
  return { state: s, metrics: metrics(s), ending: ending(s) };
}
