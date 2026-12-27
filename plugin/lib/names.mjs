// Exercise names in other languages, turned into the English ones every rule here knows.
// A bad knee has to stop Kniebeugen too, and Bankdrücken is the same lift as bench press.
import { fullName } from './planner.js';

const table = {
  'incline bench press': 'schrägbankdrücken, schraegbankdruecken, press inclinado, press de banca inclinado, développé incliné, supino inclinado, panca inclinata',
  'bulgarian split squat': 'bulgarische kniebeuge, bulgarische kniebeugen, sentadilla búlgara, sentadillas búlgaras, agachamento búlgaro, squat bulgare, fente bulgare',
  squat: 'kniebeuge, kniebeugen, sentadilla, sentadillas, agachamento, agachamentos, accosciata, accosciate, przysiad, przysiady, kniebuiging, kniebuigingen, uthak baithak, baithak, स्क्वाट, स्क्वॉट, स्क्वाट्स, उठक बैठक, बैठक',
  'leg press': 'beinpresse, beinpressen, presse à cuisses, presse a cuisses, prensa de piernas, prensa, pressa per gambe, pressa gambe, suwnica, beenpers, लेग प्रेस',
  lunge: 'ausfallschritt, ausfallschritte, zancada, zancadas, fente, fentes, afundo, afundos, affondo, affondi, wykrok, wykroki, uitvalspas, uitvalspassen, लंज, लंजेस',
  'leg extension': 'beinstrecker, beinstreckung, extensión de piernas, extensiones de piernas, extension de piernas, cadeira extensora, लेग एक्सटेंशन',
  'leg curl': 'beinbeuger, beincurl, beincurls, curl femoral, mesa flexora, cadeira flexora, लेग कर्ल',
  'calf raise': 'wadenheben, elevación de talones, elevaciones de talones, gemelos, mollets, panturrilha, wspięcia na palce, काफ रेज',
  'bench press': 'bankdrücken, bankdruecken, press de banca, press banca, développé couché, developpe couche, supino, panca piana, distensioni su panca, wyciskanie leżąc, wyciskanie na ławce, bankdrukken, बेंच प्रेस, बेंचप्रेस',
  'overhead press': 'schulterdrücken, schulterdruecken, überkopfdrücken, press militar, press de hombros, press de hombro, développé militaire, developpe militaire, desenvolvimento, lento avanti, wyciskanie żołnierskie, schouderdrukken, ओवरहेड प्रेस, शोल्डर प्रेस',
  deadlift: 'kreuzheben, peso muerto, soulevé de terre, souleve de terre, levantamento terra, stacco da terra, stacchi da terra, stacchi, martwy ciąg, डेडलिफ्ट',
  row: 'rudern, remo, remada, tirage horizontal, rematore, wiosłowanie, roeien, रो',
  'rowing machine': 'rudergerät, rudergeraet, rameur, remoergómetro, máquina de remo, vogatore, roeimachine',
  'push-ups': 'liegestütz, liegestütze, liegestützen, liegestuetze, flexión, flexiones, flexión de brazos, flexiones de brazos, flexões, flexão, flexão de braço, pompes, piegamenti, piegamenti sulle braccia, flessioni, pompki, opdrukken, dand, dands, पुश अप, पुश अप्स, पुशअप, पुशअप्स, दंड',
  'pull-ups': 'klimmzug, klimmzüge, klimmzuege, dominada, dominadas, tractions, trazioni, podciąganie, optrekken, barra fixa, पुल अप, पुल अप्स, पुलअप, पुलअप्स',
  'lat pulldown': 'latzug, latziehen, jalón al pecho, jalon al pecho, tirage vertical, tirage poitrine, puxada, puxada alta, ściąganie drążka, लैट पुलडाउन',
  'hip thrust': 'hüftheben, empuje de cadera, elevação pélvica, poussée de hanches', 'glute bridge': 'beckenheben, puente de glúteos, puente de gluteos, pont fessier, ponte per glutei',
  plank: 'unterarmstütz, plancha, gainage, prancha, deska, प्लैंक', dips: 'barrenstütz, barrenstütze, fondos, dippen, डिप्स',
  curl: 'bizepscurl, bizepscurls, armbeugen, curl de bíceps, curl de biceps, rosca direta, rosca bíceps, uginanie ramion, बाइसेप कर्ल, बाइसेप्स कर्ल, कर्ल',
  'lateral raise': 'seitheben, elevación lateral, elevaciones laterales, élévations latérales, elevação lateral, alzate laterali, zijwaarts heffen',
  'sit-ups': 'abdominales, abdominaux, addominali, brzuszki', 'jumping jacks': 'hampelmann, hampelmänner, pajacyki', 'jumping rope': 'seilspringen, saltar la comba, saltar a la comba, corde à sauter, रस्सी कूदना',
  running: 'laufen, joggen, dauerlauf, correr, corriendo, courir, course à pied, course a pied, corsa, corrida, bieganie, hardlopen, daudna, दौड़, दौड़ना, रनिंग, जॉगिंग',
  walking: 'spazieren, spazierengehen, spaziergang, gehen, caminar, caminata, andar, marcher, marche à pied, camminata, camminare, caminhada, wandelen, chalna, पैदल चलना, चलना, वॉकिंग',
  cycling: 'radfahren, fahrradfahren, radeln, ciclismo, bicicleta, vélo, cyclisme, cyclette, fietsen, jazda na rowerze, साइकिल, साइकिल चलाना, साइकलिंग',
  swimming: 'schwimmen, nadar, natación, natacion, natation, nager, nuoto, nuotare, natação, pływanie, zwemmen, तैराकी, तैरना, स्विमिंग',
  romanian: 'rumänisches, rumänische, rumano, roumain, rumeno, romeno, rumuński', incline: 'schrägbank, schraegbank, inclinado, inclinada, incliné, inclinata, इनक्लाइन', 'one-arm': 'einarmig, einarmiges, einarmige',
  barbell: 'langhantel, barra, à la barre, rowing barre, bilanciere, sztanga, sztangą, sztangi, halterstang, बारबेल', dumbbell: 'kurzhantel, kurzhanteln, mancuerna, mancuernas, haltère, haltères, halteres, manubri, manubrio, hantle, hantlami, डंबल, डम्बल',
  cable: 'kabelzug, kabel, seilzug, polea, poulie, polia',
};
const gear = ['barbell', 'dumbbell', 'cable', 'incline', 'one-arm', 'romanian'];
const small = 'mit|am|an|der|dem|im|con|en|de|del|la|el|las|los|per|su|sulla|avec|au|à|le|les|sur|com|na|da|do|z|ze|met|से|के साथ';
const alone = names => new RegExp('(?<![\\p{L}\\p{M}\\p{N}])(?:' + names + ')(?![\\p{L}\\p{M}\\p{N}])', 'giu');
const words = Object.entries(table).flatMap(([english, names]) => names.split(', ').map(name => [name.normalize('NFC'), english])).sort(([first], [second]) => second.length - first.length);
const english = new Map(words);
const anyWord = alone(words.map(([name]) => name.replace(/ /g, '[ -]')).join('|'));
const smallWords = alone(small);
// German joins words: Kurzhantelbankdrücken is a dumbbell bench press.
const joined = /(?<!\p{L})(kurzhantel|langhantel|schrägbank|kabel|front|kettlebell|goblet)[ -]?(?=(?:schrägbank)?(?:bankdrücken|kniebeugen?|rudern|kreuzheben|schulterdrücken|curls?|seitheben))/giu;

export function inEnglish(name) {
  const plain = name.normalize('NFC').replace(joined, '$1 ');
  const said = [];
  const rest = plain.replace(anyWord, found => { said.push(english.get(found.toLowerCase().replace(/-/g, ' '))); return ' '; });
  if (!said.length) { const full = fullName(name); return full ? full[0].toUpperCase() + full.slice(1) : name; }
  const left = rest.replace(smallWords, ' ').replace(/[\s,()-]+/g, ' ').trim();
  const full = [...said.filter(part => gear.includes(part)), left, ...said.filter(part => !gear.includes(part))].filter(Boolean).join(' ').toLowerCase();
  return full[0].toUpperCase() + full.slice(1);
}

// Goes through what a tool was given. Food and other text stay as they are.
const named = ['exercises', 'moves', 'sports'];
export function namesInEnglish(args) {
  if (!args || typeof args !== 'object') return args;
  if (Array.isArray(args)) return args.map(namesInEnglish);
  return Object.fromEntries(Object.entries(args).map(([key, value]) => {
    if (named.includes(key) && Array.isArray(value)) return [key, value.map(entry => (typeof entry?.name === 'string' ? { ...namesInEnglish(entry), name: inEnglish(entry.name) } : entry))];
    if (['exercise', 'activity'].includes(key) && typeof value === 'string') return [key, inEnglish(value)];
    if (key === 'avoid' && Array.isArray(value)) return [key, value.map(entry => (typeof entry === 'string' ? inEnglish(entry) : entry))];
    return [key, ['sessions', 'workouts', 'plan', 'practice', 'cardio', 'targetLift', 'moreLifts', 'pain', 'maxes', 'knownLifts'].includes(key) ? namesInEnglish(value) : value];
  }));
}
