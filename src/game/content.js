// The eight decisions of the pitch run, one per big idea. Short spoken lines, numbers in passing.
// `good` marks the roll-up move. Options are shuffled per game so the right one isn't always first.

export const CHAPTERS = {
  prologue: 'Prologue · The stall',
  q1: 'Q1 · Acquire',
  q2: 'Q2 · Integrate',
  q3: 'Q3 · Expand',
  q4: 'Q4 · Cross-sell',
  epilogue: 'Two years on',
};

export const DECISION_COPY = [
  {
    chapter: 'prologue',
    idea: 'The staircase',
    ask: 'A lab just shipped your product for free.',
    detail: 'You built a nice creative tool. This morning a model does the same thing, built in.',
    options: [
      { good: false, label: 'Build a better tool', sub: 'Ship faster than the labs' },
      { good: true, label: 'Own the work instead', sub: 'Climb from product to outcomes' },
    ],
    result: {
      true: "Products get copied in one launch. Owning the work doesn't.",
      false: 'You rebuilt it in a quarter. It got copied again in a week.',
    },
    lesson: 'Value climbs a staircase: product, services, outcomes, roll-up.',
  },
  {
    chapter: 'q1',
    idea: 'The five filters',
    ask: 'Two studios will take a call. Which do you buy?',
    detail: 'Five filters before any offer. Flip the cards.',
    filters: true,
    options: [
      { good: false, label: 'Loud Pixel', sub: 'Biggest revenue on the island', studio: 'loud' },
      { good: true, label: 'Tidy Frame', sub: 'Smaller, steady, same workflows', studio: 'tidy' },
    ],
    result: {
      true: 'Tidy Frame passes all five. North Copy, next door, passes too.',
      false: "Loud Pixel's revenue was one-off projects, and its data is missing.",
    },
    lesson: 'Size is not the filter. Retainers, churn, workflows, founder, data.',
  },
  {
    chapter: 'q1',
    idea: 'The deal',
    ask: 'How do you structure the deal?',
    detail: 'Studios trade at about 1.2x revenue. The founder is still the reason clients stay.',
    options: [
      { good: false, label: 'All cash, 100%', sub: 'Clean. The founder walks away rich.' },
      { good: true, label: '75%, founder keeps equity', sub: 'Six months of revenue upfront, rest in shares' },
    ],
    result: {
      true: 'The founder stays and keeps a real stake. The crew joins.',
      false: 'The founder took the cash and left. The clients start to wonder.',
    },
    lesson: 'Majority upfront, founders keep skin in, share swaps over cash.',
  },
  {
    chapter: 'q1',
    idea: 'Equity first',
    ask: 'A lender offers double the cash.',
    detail: 'The catch: a covenant says margin can never dip.',
    options: [
      { good: true, label: 'Stay on equity', sub: 'Less cash, no strings' },
      { good: false, label: 'Take the debt', sub: 'Twice the war chest' },
    ],
    result: {
      true: 'Less cash, but nobody else gets a vote while we change things.',
      false: 'More cash. And a lender watching every month of margin.',
    },
    lesson: 'Equity first. Debt only at scale, never mid-change.',
  },
  {
    chapter: 'q2',
    idea: 'The first 90 days',
    ask: 'The deal is done. What happens on day one?',
    detail: 'Same playbook for every studio we buy.',
    options: [
      { good: false, label: 'Engineer in, OS mandated', sub: 'Fastest way to the margin' },
      { good: true, label: 'Founder meets every client', sub: 'Engineer moves in week two, shows proof' },
    ],
    result: {
      true: 'Clients met, busywork mapped, memory live. The crew asks for more skills.',
      false: 'A client felt the change before anyone called them. They walked.',
    },
    lesson: 'Meet the clients first. One workflow engineer per studio. Show proof, then help.',
  },
  {
    chapter: 'q3',
    idea: 'Revenue over cost',
    ask: 'A brand asks: can you do it cheaper now?',
    detail: 'The OS cut the busywork. The brand has noticed.',
    options: [
      { good: false, label: '30% cheaper', sub: 'Pass the savings on' },
      { good: true, label: 'Faster, more, we own the number', sub: 'Same budget, ten times the output' },
    ],
    result: {
      true: 'Bigger scope, same budget. The brand pays for the outcome.',
      false: 'You gave the margin away, and taught them to ask again.',
    },
    lesson: "Don't sell cheaper. Sell faster. Cost wins get copied in 18 to 24 months.",
  },
  {
    chapter: 'q3',
    idea: 'Value in the centre',
    ask: 'The brand wants more. Who signs the contract?',
    detail: 'Each studio could sign its own. Or brands could buy from ShopOS.',
    options: [
      { good: false, label: 'Each studio signs its own', sub: 'Studios keep full control' },
      { good: true, label: 'Brands buy from ShopOS', sub: 'One front, one memory per brand' },
    ],
    result: {
      true: 'One contract, one memory. Every brief makes the next one smarter.',
      false: "Every tent has its own pile. That's a family of businesses.",
    },
    lesson: 'Value accrues in the centre, or it is not a roll-up.',
  },
  {
    chapter: 'q4',
    idea: 'Cross-sell',
    ask: 'You have cash left. How do you grow?',
    detail: 'Three more studios would sell tomorrow.',
    options: [
      { good: false, label: 'Buy three more now', sub: 'Integrate them later' },
      { good: true, label: 'Cross-sell the brand', sub: 'Roll it into a sister studio' },
    ],
    result: {
      true: 'The brand rolls next door. Memory already knows its taste.',
      false: 'Big revenue. None of it runs on the OS yet.',
    },
    lesson: 'Buy, boost, bundle, in that order. One brand, many studios.',
  },
];

export const ENDINGS = {
  collective: {
    title: 'The Collective',
    line: 'Studios on one OS, brands buying from one front. Priced like software.',
  },
  family: {
    title: 'A family of businesses',
    line: 'Profitable studios, each on its own. Priced like an agency.',
  },
  covenant: {
    title: 'Covenant',
    line: 'The margin dipped mid-change, and the lender took the wheel.',
  },
  empty: {
    title: 'Empty tents',
    line: 'The founders left, and the clients followed them.',
  },
};
