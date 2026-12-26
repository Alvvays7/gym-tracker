// Reads the barcodes used on food: EAN-13, UPC-A, EAN-8, and UPC-E.
// Safari, Firefox, and some desktop browsers have no built-in reader.

// Bar and space widths for each digit. Mirrored widths form the second ("G") set.
const widths = ['3211', '2221', '2122', '1411', '1132', '1231', '1114', '1312', '1213', '3112']
  .map((digits) => [...digits].map(Number));
const mirrored = widths.map((digit) => [...digit].reverse());
const firstDigits = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
const shortChecks = ['GGGLLL', 'GGLGLL', 'GGLLGL', 'GGLLLG', 'GLGGLL', 'GLLGGL', 'GLLLGG', 'GLGLGL', 'GLGLLG', 'GLLGLG'];

// Positions count alternating bars and spaces from the first bar.
const layouts = [
  { runs: 59, modules: 95, left: [3, 7, 11, 15, 19, 23], right: [32, 36, 40, 44, 48, 52], guards: [0, 1, 2, 27, 28, 29, 30, 31, 56, 57, 58] },
  { runs: 43, modules: 67, left: [3, 7, 11, 15], right: [24, 28, 32, 36], guards: [0, 1, 2, 19, 20, 21, 22, 23, 40, 41, 42] },
  { runs: 33, modules: 51, left: [3, 7, 11, 15, 19, 23], right: [], guards: [0, 1, 2, 27, 28, 29, 30, 31, 32] },
];

export function hasValidCheck(code) {
  const digits = [...code].map(Number).reverse();
  return digits.reduce((sum, digit, index) => sum + digit * (index % 2 ? 3 : 1), 0) % 10 === 0;
}

// Small packs print a shortened UPC. The full number is what databases store.
function expandShort(system, digits, check) {
  const [a, b, c, d, e, last] = digits;
  const middle = last <= '2' ? a + b + last + '0000' + c + d + e
    : last === '3' ? a + b + c + '00000' + d + e
      : last === '4' ? a + b + c + d + '00000' + e : a + b + c + d + e + '0000' + last;
  const code = '0' + system + middle + check;
  return hasValidCheck(code) ? code : null;
}

// Accepts a typed number and returns the full code, or null when a digit is wrong.
export function readCode(text) {
  const code = text.replace(/[\s-]/g, '');
  if (!/^(?:\d{8}|\d{12,13})$/.test(code)) return null;
  if (hasValidCheck(code)) return code.length === 12 ? '0' + code : code;
  return code.length === 8 && /^[01]/.test(code) ? expandShort(code[0], code.slice(1, 7), code[7]) : null;
}

// Finds where a line of brightness values crosses between light and dark, to a fraction of a pixel.
function findEdges(line) {
  let highest = -Infinity;
  let lowest = Infinity;
  for (const value of line) {
    if (value > highest) highest = value;
    if (value < lowest) lowest = value;
  }
  // Smaller changes than this are noise or print texture.
  const step = Math.max(10, (highest - lowest) * 0.15);
  const turns = [];
  let high = 0;
  let low = 0;
  let falling = null;
  for (let index = 1; index < line.length; index += 1) {
    if (line[index] > line[high]) high = index;
    if (line[index] < line[low]) low = index;
    if (falling !== true && line[high] - line[index] > step) {
      turns.push(high);
      falling = true;
      low = index;
    } else if (falling !== false && line[index] - line[low] > step) {
      if (turns.length) turns.push(low);
      falling = false;
      high = index;
    }
  }
  if (turns.length) turns.push(falling ? low : high);

  // Blur lowers the peaks of narrow bars, so each edge sits halfway between its own light and dark.
  const edges = [];
  for (let turn = 1; turn < turns.length; turn += 1) {
    const middle = (line[turns[turn - 1]] + line[turns[turn]]) / 2;
    const darker = line[turns[turn]] < middle;
    let index = turns[turn - 1] + 1;
    while (index < turns[turn] && line[index] < middle !== darker) index += 1;
    const change = line[index] - line[index - 1];
    edges.push(index - 1 + (change ? (middle - line[index - 1]) / change : 0));
  }
  return edges;
}

function readDigit(runs, sets) {
  const total = runs.reduce((sum, run) => sum + run, 0);
  let best = { error: Infinity };
  sets.forEach((set, index) => set.forEach((digit, value) => {
    const error = digit.reduce((sum, width, position) => sum + Math.abs(width - (runs[position] * 7) / total), 0);
    if (error < best.error) best = { error, value, set: 'LG'[index] };
  }));
  return best.error < 1.7 ? best : null;
}

function readLayout(edges, start, length, { runs, modules, left, right, guards }) {
  const end = start + runs;
  if (end >= edges.length) return null;
  const unit = (edges[end] - edges[start]) / modules;
  // A barcode has clear space on both sides. Without it, this is part of something longer.
  if (edges[start] - (edges[start - 1] ?? -4 * unit) < 4 * unit) return null;
  if ((edges[end + 1] ?? length + 4 * unit) - edges[end] < 4 * unit) return null;
  const run = (index) => edges[start + index + 1] - edges[start + index];
  const mean = (list) => list.reduce((sum, index) => sum + run(index), 0) / list.length;
  // Blur and ink make every bar a little wide or narrow by the same amount. The guard bars show how much.
  const spread = (mean(guards.filter((index) => index % 2 === 0)) - mean(guards.filter((index) => index % 2))) / 2;
  if (Math.abs(spread) > unit * 0.8) return null;
  const width = (index) => (run(index) + (index % 2 ? spread : -spread)) / unit;
  if (guards.some((index) => width(index) < 0.4 || width(index) > 1.7)) return null;

  const read = (positions, sets) => positions.map((position) => readDigit([0, 1, 2, 3].map((offset) => width(position + offset)), sets));
  const first = read(left, [widths, mirrored]);
  const second = read(right, [widths]);
  if ([...first, ...second].includes(null)) return null;
  const digits = [...first, ...second].map(({ value }) => value).join('');
  const sets = first.map(({ set }) => set).join('');

  if (runs === 43) return sets === 'LLLL' && hasValidCheck(digits) ? digits : null;
  if (runs === 33) {
    const swapped = [...sets].map((set) => (set === 'L' ? 'G' : 'L')).join('');
    const system = shortChecks.includes(sets) ? '0' : '1';
    const check = shortChecks.indexOf(system === '0' ? sets : swapped);
    return check < 0 ? null : expandShort(system, digits, String(check));
  }
  const lead = firstDigits.indexOf(sets);
  return lead >= 0 && hasValidCheck(lead + digits) ? lead + digits : null;
}

export function readLine(line) {
  const edges = findEdges(line);
  if (edges.length % 2) edges.pop();
  // The pack may be upside down, so read the line both ways.
  for (const direction of [edges, edges.map((edge) => line.length - 1 - edge).reverse()]) {
    for (let start = 0; start < direction.length; start += 2) {
      for (const layout of layouts) {
        const code = readLayout(direction, start, line.length, layout);
        if (code) return code;
      }
    }
  }
  return null;
}

// Reads several lines across and down the picture. Two have to agree before a code counts.
export function readBarcode({ data, width, height }) {
  const brightness = (x, y) => {
    const index = (y * width + x) * 4;
    return data[index] * 0.3 + data[index + 1] * 0.59 + data[index + 2] * 0.11;
  };
  const votes = new Map();
  const scan = (length, breadth, at, count) => {
    for (let step = 1; step < count; step += 1) {
      const position = Math.min(breadth - 2, Math.max(1, Math.round((breadth * step) / count)));
      const line = Float32Array.from({ length }, (_, index) => (at(index, position - 1) + at(index, position) + at(index, position + 1)) / 3);
      const code = readLine(line);
      if (!code) continue;
      votes.set(code, (votes.get(code) ?? 0) + 1);
      if (votes.get(code) === 2) return code;
    }
    return null;
  };
  if (width < 60 || height < 3) return null;
  return scan(width, height, brightness, 32) ?? scan(height, width, (x, y) => brightness(y, x), 32);
}
