// Pure board operations. Row 0 is the bottom row. Columns are always gravity-settled.

export const EMPTY = -1;
export const STONE = -2;

export type Board = { cols: number; rows: number; cells: number[] };
export type Pos = { c: number; r: number };
export type PoppedCell = Pos & { color: number };
export type Fall = { c: number; fromR: number; toR: number; value: number };
export type StepResult = { popped: PoppedCell[]; stones: Pos[]; falls: Fall[]; groups: number };

export const createBoard = (cols: number, rows: number): Board => ({
  cols,
  rows,
  cells: new Array<number>(cols * rows).fill(EMPTY),
});

export const cloneBoard = (b: Board): Board => ({ cols: b.cols, rows: b.rows, cells: b.cells.slice() });

export const getCell = (b: Board, c: number, r: number): number => {
  if (c < 0 || c >= b.cols || r < 0 || r >= b.rows) return EMPTY;
  return b.cells[r * b.cols + c] ?? EMPTY;
};

export const setCell = (b: Board, c: number, r: number, v: number): void => {
  b.cells[r * b.cols + c] = v;
};

export const columnHeight = (b: Board, c: number): number => {
  let h = 0;
  while (h < b.rows && getCell(b, c, h) !== EMPTY) h++;
  return h;
};

export const maxHeight = (b: Board): number => {
  let m = 0;
  for (let c = 0; c < b.cols; c++) m = Math.max(m, columnHeight(b, c));
  return m;
};

/** Places value on top of column c. Returns the landing row, or null if the column is full. */
export const dropInto = (b: Board, c: number, value: number): number | null => {
  const h = columnHeight(b, c);
  if (h >= b.rows) return null;
  setCell(b, c, h, value);
  return h;
};

/** Orthogonally connected same-color gem groups of at least minSize, in scan order. */
export const findGroups = (b: Board, minSize: number): Pos[][] => {
  const seen = new Array<boolean>(b.cols * b.rows).fill(false);
  const groups: Pos[][] = [];
  for (let r = 0; r < b.rows; r++) {
    for (let c = 0; c < b.cols; c++) {
      const color = getCell(b, c, r);
      if (color < 0 || seen[r * b.cols + c]) continue;
      const group: Pos[] = [];
      const stack: Pos[] = [{ c, r }];
      seen[r * b.cols + c] = true;
      while (stack.length > 0) {
        const p = stack.pop();
        if (!p) break;
        group.push(p);
        for (const [dc, dr] of DIRS) {
          const nc = p.c + dc;
          const nr = p.r + dr;
          if (getCell(b, nc, nr) !== color || seen[nr * b.cols + nc]) continue;
          seen[nr * b.cols + nc] = true;
          stack.push({ c: nc, r: nr });
        }
      }
      if (group.length >= minSize) groups.push(group);
    }
  }
  return groups;
};

const DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/** Compacts every column downward. Returns the moves for animation. */
export const applyGravity = (b: Board): Fall[] => {
  const falls: Fall[] = [];
  for (let c = 0; c < b.cols; c++) {
    let write = 0;
    for (let r = 0; r < b.rows; r++) {
      const v = getCell(b, c, r);
      if (v === EMPTY) continue;
      if (r !== write) {
        setCell(b, c, write, v);
        setCell(b, c, r, EMPTY);
        falls.push({ c, fromR: r, toR: write, value: v });
      }
      write++;
    }
  }
  return falls;
};

/** One chain step: pop all groups, break adjacent stones, apply gravity. Null if nothing matches. */
export const resolveStep = (b: Board, minSize: number): StepResult | null => {
  const groups = findGroups(b, minSize);
  if (groups.length === 0) return null;
  const popped: PoppedCell[] = [];
  const stones: Pos[] = [];
  for (const g of groups) for (const p of g) popped.push({ c: p.c, r: p.r, color: getCell(b, p.c, p.r) });
  for (const p of popped) {
    for (const [dc, dr] of DIRS) {
      const nc = p.c + dc;
      const nr = p.r + dr;
      if (getCell(b, nc, nr) !== STONE) continue;
      setCell(b, nc, nr, EMPTY);
      stones.push({ c: nc, r: nr });
    }
  }
  for (const p of popped) setCell(b, p.c, p.r, EMPTY);
  stones.sort((x, y) => x.r - y.r || x.c - y.c);
  return { popped, stones, falls: applyGravity(b), groups: groups.length };
};

export type SimResult = { ok: boolean; chain: number; popped: number; board: Board };

/** Drops a gem on a copy of the board and fully resolves it (no timing). */
export const simulateDrop = (b: Board, c: number, color: number, minSize: number): SimResult => {
  const board = cloneBoard(b);
  if (dropInto(board, c, color) === null) return { ok: false, chain: 0, popped: 0, board };
  let chain = 0;
  let popped = 0;
  for (let step = resolveStep(board, minSize); step; step = resolveStep(board, minSize)) {
    chain++;
    popped += step.popped.length;
  }
  return { ok: true, chain, popped, board };
};
