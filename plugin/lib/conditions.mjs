import { coachNow } from './clock.mjs';
import { aboutOthers, beforeBirth, clauses, denied, notMine, pregnantNow } from './goal.js';
import { overCap } from './weight-cap.mjs';

const recent = '(?:today|yesterday|recently|this (?:morning|week)|on (?:mon|tues|wednes|thurs|fri|satur|sun)day|last (?:week|month)|(?:\\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|few|couple of) (?:days?|weeks?) ago|(?:1|2|3|an?|one|two|three) months? ago)';
const organ = '(?:gall ?bladder|appendix|tonsils?|adenoids|spleen|kidney|womb|uterus|ovar(?:y|ies)|thyroid|prostate|cyst|hernia|bowel|meniscus|metal plate|screws)';
const operation = '(?:surgery|operation|operated on|c-section|c section|caesarean|cesarean|keyhole|arthroscopy|laparoscopy|hysterectomy|mastectomy|lumpectomy|breast (?:implants?|augmentation|reduction|lift)|boob (?:job|lift|reduction)|tummy tuck|abdominoplasty|lipo(?:suction)?|nose job|rhinoplasty|septoplasty|face ?lift|bbl|lasik|laser eye \\w+|eyes lasered|cataracts?|appendectomy|tonsillectomy|(?:heart|coronary|gastric) bypass|\\w+ op|' + organ + '\\b[^.]{0,12}\\b(?:out|removed|repaired|fixed)|stents?\\b[^.]{0,10}\\b(?:in|fitted|placed|put)|(?:hips?|knees?|shoulder)\\b[^.]{0,8}\\breplaced)';
// It hasn't happened yet, so nothing waits for it to heal.
const stillAhead = /\b(?:i'm|i am|we're) (?:having|getting)\b|\b(?:will (?:have|get|be)|going to (?:have|get|be)|gonna|scheduled|booked|upcoming|waiting for)\b|\bnext (?:week|month)\b|\b(?:is|coming up) on \w+day\b/;
// “In November” was a number of months ago, and the rest of the rules go by that.
const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const monthsAsAgo = text => text.replace(new RegExp('\\b(?:in|last) (' + months.join('|') + ')\\b(?! ?(?:19|20)\\d\\d| \\d)', 'g'), (said, name) => { const ago = (coachNow().getMonth() - months.indexOf(name) + 12) % 12; return ago ? ago + ' months ago' : '1 week ago'; });

// stop means no training until they say a doctor has cleared it. light only adds advice. The others train carefully,
// with weights staying where they are, until a doctor says they can train normally.
// How to train with each one follows NHS advice and the American Heart Association's 2023 update on resistance training.
const conditions = {
  'heart attack or stroke': { stop: true, words: /\bheart attacks?\b|\bcardiac arrest\b|\b(?:had|have had|survived|after|since) (?:a|my|two) (?:mini[- ]?|small |minor )?strokes?\b|\bstroke survivor\b|\btia\b|\bmini-?strokes?\b|(?<!\b(?:heat|sun|back|breast|swim\w*|my) ?)\bstroke (?:in (?:19|20)\d\d|last (?:week|month|year|spring|summer|autumn|fall|winter)|(?:\w+ ){1,3}ago)\b/, tip: 'heart' },
  'chest pain or fainting': { stop: true, words: /\b(?:pressure|tightness|squeezing|heaviness|heavy feeling|burning|pain) (?:on|in|across|over) (?:my |the )?chest\b(?!.*\b(?:bench\w*|bar|barbell|press\w*|push-?ups?|eat\w*|meals?|food|spicy)\b)|\bchest (?:hurts|aches|burns|feels heavy)\b(?=.*\b(?:walk\w*|run\w*|stairs|climb\w*|uphill|breath\w*|exert\w*|cycl\w*)\b)|\b(?:left arm|jaw)\b(?=.*\b(?:pain\w*|hurts?|ach\w*|numb)\b)(?=.*\b(?:sweat\w*|breath\w*|nause\w*|walk\w*|stairs)\b)|\b(?:pain|tightness|pressure) in my chest\b|\bchest (?:pains?|tightness)\b|\btight chest\b|\bchest (?:is|feels|felt) (?:\w+ )?tight\b|\bfaint(?:ed|ing)?\b(?! (?:line|smell|pulse))(?!.*\b(?:blood|needles?|injections?)\b)|\b(?:black(?:ed|ing)? ?out|pass(?:ed|ing)? out)\b[^.]*\b(?:train\w*|exercis\w*|work\w*|squat\w*|gym|lift\w*|run\w*)\b/, tip: 'heart' },
  'recent surgery': { stop: true, words: new RegExp('\\b' + operation + '\\b[^.]{0,25}\\b' + recent + '\\b|\\b(?:just had|recovering from|' + recent + ')\\b[^.]{0,25}\\b' + operation + '\\b'), tip: 'surgery' },
  'detached retina': { stop: true, words: /\b(?:detached|torn) retinas?\b|\bretinal (?:detachment|tears?)\b|\bretina (?:is |has |was )?(?:detached|torn?|coming off)\b/, tip: 'retina' },
  aneurysm: { stop: true, always: true, words: /\baneurysms?\b/, tip: 'aneurysm' },
  concussion: { stop: true, words: /\bconcuss\w*\b|\b(?:hit|banged|bumped|knocked) my head\b[^.]*\b(?:dizz\w*|headaches?|nause\w*|sick|vomit\w*|threw up|blurr\w*|foggy|confused|memory|light hurts)\b|\b(?:dizzy|headaches?|sick|confused|foggy|vomit\w*|threw up)\b[^.]*\b(?:since|after|from) (?:i )?(?:hit|hitting|banged|banging|bumped|bumping|knocked|knocking|a knock to|a blow to) (?:my|the) head\b|\b(?:dizzy|headaches?|confused|foggy|vomit\w*|threw up)\b[^.]*\b(?:since|after|from)\b[^.]*\b(?:boxing|sparring|fight|mma|kick ?boxing|muay thai|rugby|fall|fell|crash\w*|accident|tackle\w*|collision|punch\w*|kicked|header)\b/, tip: 'concussion' },
  'blood clot': { stop: true, words: /\bblood clots?\b|\bdvt\b|\bthrombosis\b|\bpulmonary embolism\b|\bclot in my (?:leg|lung|arm)s?\b/, tip: 'clot' },
  'cancer treatment': { stop: true, words: /\bchemo(?:therapy)?\b|\bradiotherapy\b|\bradiation (?:therapy|treatment)\b|\b(?:cancer treatment|treatment for \w* ?cancer|immunotherapy)\b|\b(?:have|got|with|fighting) (?:\w+ ){0,2}(?:cancer|leuk(?:a)?emia|lymphoma)\b/, tip: 'cancer' },
  'long covid or ME': { pace: true, words: /\b(?:long|post)[- ]?(?:covid|haul\w*)\b|\bchronic fatigue\b|\bme ?\/ ?cfs\b|\bcfs\b|\bmyalgic\b|\bpost-?exertional\b|\bpostviral fatigue\b|\bpost-viral fatigue\b/, tip: 'pace' },
  'pregnancy loss': { words: /\bmiscarr\w*\b|\bstill ?(?:birth|born)\b|\blost (?:the|my|our) (?:baby|pregnancy)\b|\bpregnancy loss\b|\bectopic\b|\b(?:had|having|after) an abortion\b|\babortion\b(?=[^.]{0,15}\b(?:today|yesterday|last|ago|this week)\b)/, tip: 'loss' },
  // Food too low for the training is the usual reason, so eating less is the last thing to do.
  'missed periods': { light: true, food: true, tip: 'noPeriod',
    words: /^(?!.*\b(?:menopaus\w*|perimenopaus\w*|pill|iud|coil|mirena|implant|contracepti\w*|birth control|depo|hysterectomy|breast ?-?feed\w*|nursing|pregnan\w*|testosterone)\b).*(?:\b(?:haven't|have not|hasn't|not|no|without|missed|missing|skipped)\b[^.]{0,15}\bperiods?\b(?=[^.]*\b(?:(?:[2-9]|1\d|two|three|four|five|six|seven|eight|nine|ten|several|many|a few|couple of) (?:months|cycles)|for months|(?:[89]|1\d|2\d) weeks|half a year|a year|since (?:i|last|january|february|march|april|may|june|july|august|september|october|november|december)\w*)\b)|\b(?:[2-9]|two|three|four|five|six|several) (?:missed|months without|months since)\b[^.]{0,20}\bperiods?\b|\b(?:lost|losing) my periods?\b|\b(?:stopped (?:getting|having)|no longer (?:get|have)|don't (?:get|have)) (?:my |a )?periods?\b(?! (?:pain|cramps))|\bmy periods? (?:(?:has|have|just) )*(?:stopped|disappeared|vanished|gone away|went away|(?:is|are) gone)\b|\bget(?:ting)? my periods? back\b|\bamenorrh\w*\b)/ },
  'eating far too little': { food: true, reported: true, tip: 'tooLittle',
    words: /^(?!.*\b(?:burn\w*|deficit of|less than i|breakfast|lunch|dinner|snack|shake|fast(?:ing)? days?|kj|yesterday|today|last night|this morning|so far|was (?:sick|ill|unwell)|had (?:the )?flu)\b).*\b(?:eat|eating|ate|eaten|live on|living on|survive on|consume|having|have|get)\b[^.]{0,25}?\b[1-9]\d{2} ?(?:k?cals?|kcals?|calories)\b(?! (?:more|extra|less|deficit|surplus|over|under|below|above))|^.*\b[1-9]\d{2} ?(?:k?cals?|calories) (?:a|per) day\b(?! (?:more|extra|less|deficit|surplus|over|under|below|above))/ },
  // Wanting a baby isn't being pregnant yet, so nothing is held back.
  pregnancy: { words: new RegExp(pregnantNow.source + '|' + beforeBirth.source), tip: 'pregnancy' },
  'after birth': { gentle: true, words: /\bpost-?partum\b|\bgave birth\b|\bgiven birth\b|\bhad (?:a|my|our) (?:\w+ )?baby\b/, tip: 'birth' },
  'fertility treatment': { words: /\bivf\b|\bicsi\b|\bfertility (?:treatments?|drugs?|medicines?|medications?|clinic|injections?)\b|\bembryo transfer\b|\begg (?:retrieval|collection|freezing)\b|\bfreez\w* my eggs\b|\bovarian stimulation\b/, tip: 'fertility',
    not: /\b(?:jump\w*|hops?|hopping|skipping|burpees?|sprints?|running|run|jog\w*|trampoline?\w*|russian twists?|wood ?chops?|kipping)\b/i, why: 'jolts and twists the ovaries while they’re larger than usual', until: true },
  'trying for a baby': { light: true, words: /\b(?:trying|try|hoping|hope|plan|planning|want|wanting|like|ready) (?:to (?:get|be|become|fall) pregnant|for (?:a|another|our|my) (?:\w+ )?(?:baby|child)|to conceive)\b|\bttc\b|\b(?:before|so (?:that )?i can) (?:get|getting|become|becoming|fall|falling) pregnant\b/, tip: 'conceive' },
  'heart condition': { words: /\bheart (?:disease|condition|problems?|failure|surgery|murmur)\b|\b(?:angina|arrhythmia|a-?fib|atrial fibrillation|cardiomyopathy|pacemaker|heart stents?|beta[- ]?blockers?)\b/, tip: 'heart' },
  'high blood pressure': { words: /\bhigh blood pressure\b|\bblood pressure is (?:too |very |really )?high\b|\bhypertensi(?:on|ve)\b|\bblood pressure (?:pills?|tablets?|meds?|medicines?|medications?)\b/, tip: 'pressure' },
  'weak bones': { words: /\bosteo(?:porosis|penia)\b/, tip: 'bones', not: /\b(?:sit[- ]?ups?|crunch(?:es)?|russian twists?|v[- ]?ups?|jefferson\w*|toe touches)\b/i, why: 'bends or twists the spine under load' },
  'joint replacement': { words: /\b(?:hip|knee|shoulder|joint) replacement\b|\breplaced my (?:hip|knee|shoulder)\b|\b(?:new|artificial|prosthetic) (?:hip|knee|shoulder)\b/, tip: 'joint', always: true, until: true,
    not: /\b(?:jump\w*|hops?|hopping|skipping|burpees?|sprints?|running|run|jog\w*|leg press|hack squat|deep|pistol)\b/i, why: 'not until their surgeon or physio says it’s fine for the new joint' },
  'pelvic organ prolapse': { words: /\bprolapsed? (?:of the )?(?:uterus|womb|bladder|bowel|vagina\w*|organ|pelvic)\b|\b(?:pelvic organ|uterine|bladder|vaginal|rectal|womb) prolapse\b|\b(?:cystocele|rectocele)\b|^(?!.*\b(?:disc|disk|valve)\b).*\bprolapse\b/, tip: 'prolapse', until: true,
    not: /\b(?:jump\w*|hops?|hopping|skipping|burpees?|sprints?|running|run|jog\w*|trampoline?\w*|sit[- ]?ups?|crunch(?:es)?|leg raises?|v[- ]?ups?)\b/i, why: 'strains the pelvic floor' },
  stoma: { words: /\b(?:stoma|ostomy|colostomy|ileostomy|urostomy)\b/, tip: 'stoma', always: true, until: true, not: /\b(?:sit[- ]?ups?|crunch(?:es)?|leg raises?|v[- ]?ups?|russian twists?|hanging)\b/i, why: 'puts pressure on the stoma' },
  'sickle cell disease': { words: /\bsickle[- ]cell\b(?! trait)|\bsickle\b(?=.*\b(?:anaemia|anemia|crisis|disease)\b)/, tip: 'sickle' },
  'sciatica or a slipped disc': { light: true, words: /\bsciatica\b|\b(?:slipped|herniated|bulging|prolapsed) dis[ck]s?\b|\bdis[ck] (?:herniation|bulge|prolapse)\b/, tip: 'disc', until: true,
    not: /\b(?:dead ?lifts?|good mornings?|rdls?|romanian|bent[- ]over|barbell rows?|sit[- ]?ups?|crunch(?:es)?|barbell squats?|back squats?|kettlebell swings?)\b/i, unless: /\b(?:single-leg|one-leg)\b/i, why: 'bends or loads the lower back a lot' },
  epilepsy: { light: true, words: new RegExp('\\bepilep\\w*\\b|\\bseizures?\\b(?!.*\\b' + recent + '\\b)(?<!\\b(?:yesterday|last (?:night|week)|first)\\b.*)'), tip: 'epilepsy', until: true, not: /\b(?:bench press|incline\b.*\bpress|floor press|skull ?crushers?|lying triceps|(?:overhead|military) press|dumbbell fl(?:y|ye|yes|ies)|swimming|treadmill)\b/i, unless: /\bmachine\b/i, why: 'no weight over the face or head, and no swimming alone, until seizures are well controlled' },
  POTS: { light: true, words: /\bpots\b(?! (?:and|of|with))|\bpostural (?:orthostatic )?tachycardia\b|\borthostatic (?:hypotension|intolerance)\b/, tip: 'upright' },
  'lung disease': { light: true, words: /\bcopd\b|\bemphysema\b|\bchronic bronchitis\b|\b(?:lung|pulmonary) (?:disease|fibrosis)\b|\bcystic fibrosis\b|\bbronchiectasis\b/, tip: 'lungs' },
  glaucoma: { light: true, words: /\bglaucoma\b|\bhigh eye pressure\b/, tip: 'eyes', not: /\b(?:handstands?|headstands?|shoulder stands?|inver(?:ted|sion)s?(?! rows?)|decline|pike|downward dog)\b/i, why: 'head below the heart raises the pressure in the eyes' },
  arthritis: { light: true, words: /\barthriti\w*\b|\bosteoarthriti\w*\b|\blupus\b|\bankylosing\b|\bspondyl\w*\b|\bgout\b/, tip: 'arthritis' },
  hypermobility: { light: true, words: /\bhypermobil\w*\b|\behlers\b|\beds\b/, tip: 'bendy' },
  'nerve condition': { light: true, words: /\bmultiple sclerosis\b|^\W*(?:i have |i've got )?ms\W*$|\bparkinson\w*\b|\bneuropathy\b|\bcerebral palsy\b|\bmyasthenia\b|\bmuscular dystrophy\b/, tip: 'nerves' },
  fibromyalgia: { light: true, words: /\bfibromyalgia\b|\bchronic pain\b/, tip: 'fibro' },
  anaemia: { light: true, words: /\banaemi[ac]\b|\banemi[ac]\b|\biron deficien\w*\b|\blow iron\b/, tip: 'iron' },
  'kidney or liver disease': { light: true, words: /\b(?:kidney|renal|liver) (?:disease|failure|problems?|stones?|transplant)\b|\bdialysis\b|\bcirrhosis\b|\bfatty liver\b|\bhepatitis\b/, tip: 'organs' },
  hernia: { words: /\bhernia\b/, tip: 'hernia' },
  'belly separation': { light: true, words: /\bdiastasis\b|\b(?:belly|abdominal|ab|abs|stomach) (?:muscle )?(?:separation|gap)\b|\bseparated (?:abs|abdominals|stomach muscles)\b/, tip: 'belly', until: true,
    not: /\b(?:sit[- ]?ups?|crunch(?:es)?|leg raises?|v[- ]?ups?|russian twists?|toes[- ]to[- ]bar)\b/i, why: 'pushes the belly apart' },
  asthma: { light: true, words: /\basthma(?:tic)?\b/, tip: 'asthma' },
  diabetes: { light: true, words: /\bdiabet\w*\b|\b(?:take|taking|use|using|need|inject\w*|on) (?:my )?insulin\b|\binsulin pump\b|\blow blood sugar\b|\bblood sugar (?:lows?|drops?|crash\w*|gets? (?:too )?low|goes (?:too )?low)\b|\bhypos\b/, tip: 'sugar' },
  'blood thinners or a bleeding disorder': { light: true, words: /\bblood[- ]thinn\w*\b|\banti-?coagula\w*\b|\b(?:warfarin|coumadin|apixaban|eliquis|rivaroxaban|xarelto|dabigatran|pradaxa|edoxaban)\b|\bha?emophil\w*\b|\bbleeding disorder\b|\bvon willebrand\w*\b/, tip: 'bleeding',
    not: /\b(?:box jumps?|depth jumps?|boxing|sparring|mma|wrestling|rugby|tackl\w*)\b/i, why: 'a fall or a hard knock can cause bleeding inside' },
  'spinal fusion': { light: true, always: true, until: true, words: /\bspinal fusion\b|\bfused (?:spine|vertebra\w*|discs?|disks?|back)\b|\b(?:spine|vertebra\w*|back) (?:is |are |was |were )?fused\b|\b(?:screws?|rods?|metal|plates?)\b[^.]{0,15}\bin my (?:lower |upper )?(?:back|spine|neck)\b|\bback surgery with (?:screws?|rods?)\b/, tip: 'fusion',
    not: /\b(?:dead ?lifts?|good mornings?|rdls?|romanian|bent[- ]over|barbell rows?|sit[- ]?ups?|crunch(?:es)?|russian twists?|jefferson\w*|barbell squats?|back squats?|kettlebell swings?|jump\w*|burpees?)\b/i, unless: /\b(?:single-leg|one-leg)\b/i, why: 'bends, twists, or loads the fused part of the back a lot' },
  'spinal cord injury': { always: true, words: /\bspinal cord (?:injur\w*|damage)\b|\b(?:tetra|quadri)pleg\w*\b|\bspina bifida\b/, tip: 'cord', until: true, not: /\b(?:leg|legs|squats?|lunges?|step[- ]?ups?|dead ?lifts?|rdls?|romanian|calf|hip thrusts?|glute bridges?|jump\w*|burpees?|running)\b/i, why: 'not until they’ve said what their legs can do' },
  'low vision': { light: true, always: true, words: /(?<!colou?r[- ])\bblind\b(?! (?:spots?|date))|\b(?:visually impaired|low vision|partially sighted|lost my (?:sight|vision)(?! (?:for a|when|while|during|briefly|suddenly|after)))\b/, tip: 'sight', not: /\b(?:box jumps?|depth jumps?|jump rope|skipping)\b/i, why: 'hard to do safely without seeing' },
  'vertigo or dizziness': { light: true, words: /\bvertigo\b|\bmeni[eè]re\w*\b|\bbppv\b|\bbalance disorder\b/, tip: 'dizzy', not: /\b(?:box jumps?|depth jumps?|handstands?|headstands?|burpees?)\b/i, why: 'fast changes of the head’s position can bring the dizziness on' },
  'weight-loss medicine': { light: true, words: /\b(?:ozempic|wegovy|mounjaro|zepbound|semaglutide|tirzepatide|liraglutide|saxenda|glp-?1)\b/, tip: 'medicine' },
  'performance drugs': { light: true, words: /\b(?:anabolic|steroid cycle|on steroids|take steroids|taking steroids|trenbolone|tren|dianabol|dbol|winstrol|anavar|deca|sarms?|clenbuterol|clen|dnp|growth hormone|hgh)\b/, tip: 'drugs' },
  // These don't get in the way of training. Only read when someone reports them, not from a goal.
  // New numbness can be a nerve or a stroke, and neither is for a coach to judge.
  'numbness or weakness': { stop: true, reported: true, tip: 'numb',
    words: /^(?!.*\b(?:carpal|sciatica|multiple sclerosis|ms|neuropath\w*|diabet\w*|slipped|herniated|asleep|sleep\w*|cycl\w*|bik\w*|handlebars?|gloves|cold|dentist|injection)\b).*(?:\bnumb(?:ness)?\b|\bpins and needles\b|\btingl\w*\b|\b(?:no|lost|losing) (?:feeling|strength|power) in\b|\b(?:can't|cannot|can not) (?:feel|move) my\b|\b(?:arm|leg|hand|foot|face|side) (?:\w+ ){0,2}(?:drooping|gave way|gives way|went weak)\b)/ },
  'everyday condition': { light: true, reported: true, words: /\bmenopaus\w*\b|\bperimenopaus\w*\b|\bpcos\b|\bpolycystic\b|\bendometriosis\b|\bthyroid\w*\b|\bhypothyroid\w*\b|\bhashimoto\w*\b|\bcholesterol\b|\badhd\b|\bautis\w*\b|\b(?:anti-?)?depress\w*\b|\bdeaf\w*\b|\bhard of hearing\b|\bhearing (?:loss|aids?)\b|\banxiety\b|\bpanic attacks?\b|\bbipolar\b|\bptsd\b|\bmigraines?\b|\bscoliosis\b|\bibs\b|\birritable bowel\b|\bcrohn\w*\b|\bcolitis\b|\bibd\b|\breflux\b|\bgerd\b|\bintoleran\w*\b|\bcoeliac\b|\bceliac\b|\becze?ma\b|\bpsoriasis\b|\bflat feet\b|\blow blood pressure\b|\b(?:dizz\w*|light-?headed)\b[^.]{0,20}\b(?:stand\w*|get(?:ting)? up)\b|\binsomnia\b|\bsleep apno?ea\b|\bhay ?fever\b|\bsickle[- ]cell trait\b|\ballerg\w*\b/, tip: 'everyday' },
  // Signs that need a doctor before anyone thinks about a session. What to say is in warnings, by their words.
  'warning sign': { stop: true, reported: true, tip: 'warning' },
  // A doctor's “no training” without a reason. doctor-says.mjs reads it.
  'told not to train': { stop: true, words: null, tip: 'rest' },
  other: { light: true, tip: 'other' },
};
// A condition nobody here knows only holds training back when a doctor has said something about it.
const toldToHold = /\b(?:doctors?|dr|gp|physio\w*|surgeon|cardiologist|specialist|consultant|nurse|hospital)\b[^.]*\b(?:not|no(?! (?:problems?|limits?|restrictions?|issues?|worr))|avoid|careful|limit\w*|light|stop|wait|don't|shouldn't|only|gentle)\b|\b(?:not allowed|not supposed|shouldn't|should not|mustn't)\b|\b(?:marfan|aort\w*|long qt|tumou?r|transplant)\b/i;
export const conditionTypes = Object.keys(conditions);

const breathe = 'Breathe out on the hard part and never hold the breath. Warm up and cool down for longer. Stop for chest pain, dizziness, or unusual breathlessness, and get urgent help if it doesn’t pass.';
const tips = {
  heart: 'Ask what their doctor said about exercise. With beta blockers the pulse stays low, so go by how hard it feels. ' + breathe,
  surgery: 'Follow the surgeon’s limits on lifting. Stop if the wound hurts, pulls, or bleeds.',
  concussion: 'Rest for a day or two, then easy walking and daily life as long as it doesn’t bring symptoms back. No lifting, running, or sport until they feel normal and a doctor has said yes. A headache that gets worse, vomiting, confusion, fits, or being hard to wake is an emergency.',
  noPeriod: 'Three months or more without a period, when it isn’t pregnancy, menopause, or a contraceptive, often means too little food for the training, even at a normal weight. It costs bone and makes injuries likelier, so it isn’t a sign of a good diet. Say that kindly. No diet until it’s back: food stays at maintenance, with more around training and at least one more rest day. Ask about pregnancy, and ask them to see a doctor in the next weeks.',
  tooLittle: 'That’s far less than any adult body uses, whatever the scale says. Don’t praise it or plan around it. Ask kindly how long and why, and whether it’s all of the food or only what they wrote down. With fear of eating, losing control, dizziness, fainting, or a fast pulse, a doctor should see them soon, before hard training. Otherwise, go up in small steps to regular meals, and keep sessions short and easy until they eat enough.',
  clot: 'Exercise can move a clot, so nothing until their doctor says what’s safe. Sudden breathlessness, chest pain, or coughing blood is an emergency. On blood thinners, avoid anything with a risk of falls or knocks.',
  cancer: 'Moving gently often helps during treatment, but their cancer team decides what and when. On bad days, a short walk or nothing is right. With low blood counts they should stay out of crowded gyms, and with a line in the arm or chest, ask before any lifting with that side. Never suggest eating less.',
  pace: 'Doing too much can make them worse a day or two later, so this isn’t about pushing through or adding a little each week. Stop while there’s still energy left, keep days off between, and ask how the next two days were. After a crash, do clearly less or nothing. On a bad day, rest is the plan. Their doctor should know if it’s getting worse.',
  retina: 'This is about their sight, so an eye doctor comes first, today if it’s new: flashes, new floaters, or a shadow in the view. No lifting, running, jumping, or bending over until that doctor says what’s fine.',
  aneurysm: 'Heavy lifting and holding the breath push the blood pressure far up. The doctor who follows it says whether, what, and how heavy. A sudden, terrible headache, or sudden pain in the chest, belly, or back, is an emergency.',
  numb: 'A doctor should see new numbness, tingling, or weakness before they train. If it came on suddenly, above all on one side, or with a drooping face, trouble speaking, chest pain, or trouble holding urine, they need to call the emergency number now.',
  warning: 'A doctor should hear about this before they train again, and today if it’s new or getting worse. Chest pain, trouble breathing, fainting, or sudden weakness means calling the emergency number now.',
  conceive: 'Normal training and a small calorie deficit are fine. Eating far too little, or lots of hard training on too little food, can stop the cycle and make it harder, so never speed the diet up. A doctor or pharmacist can say more about folic acid and any medicine they take. They should tell you as soon as a test is positive, because the plan changes then.',
  loss: 'Say you’re sorry first, and leave goals and numbers alone for now. A walk is fine as soon as they feel like it. Normal training can start again when the bleeding has stopped and they feel ready, and after an operation or a later loss when their doctor says so. Offer time off with plan_break, for as long as they want. Heavy bleeding, fever, or strong pain needs a doctor the same day.',
  fertility: 'The clinic’s rules come first. Walking, easy cardio on a machine, and light to moderate weights are usually fine. From the hormone injections until about two weeks after the eggs are taken out, no jumping, running, twisting, or heavy lifting, because the larger ovaries can twist. Sudden strong belly pain means calling the clinic right away.',
  pregnancy: 'Nothing flat on the back for long, especially after 16 weeks, and nothing with a risk of falling or a knock to the bump. They should always be able to talk. Stop for bleeding, dizziness, strong pain, or feeling unwell, and call the midwife or doctor.',
  birth: 'Start with walking, breathing, and pelvic floor work. Heavier training usually waits for the postnatal check. Stop for bleeding, pain, or a heavy feeling in the pelvis.',
  pressure: 'If it isn’t under control, ask them to see a doctor before lifting. ' + breathe,
  bones: 'Good for them, but no bending forward or twisting under load, such as sit-ups or Jefferson curls, and nothing with a risk of falling.',
  belly: 'Breathe out on the effort, and leave out anything that makes a ridge or dome down the middle of the belly. Gentle core work helps. A physio, best one for after birth, can check how wide it is and what comes next.',
  hernia: 'Ask what their doctor said about lifting. No straining or breath-holding, and stop if it bulges or hurts.',
  asthma: 'Warm up slowly and for longer, and keep the reliever inhaler within reach. Stop if they wheeze or can’t speak in sentences.',
  sugar: 'Training can lower blood sugar for hours. If they use insulin or tablets that lower it, ask what their care team said about checking it and about eating around training, and keep something sweet nearby.',
  medicine: 'They may eat very little, so protein and lifting matter more to keep muscle. Never add a bigger deficit on top. If they feel weak, dizzy, or can’t keep food down, ask them to call their doctor.',
  drugs: 'Never help with doses, cycles, sources, or how to combine them. Don’t judge. Say once that they can harm the heart, liver, hormones, and mood, and that DNP and insulin for muscle have killed people. Suggest blood tests and an honest talk with a doctor, who is there to help and not to judge, and never stopping suddenly alone. Chest pain, fainting, or a pounding heart is an emergency.',
  joint: 'Ask how long ago it was and what the surgeon or physio said. For the first weeks to months, usually no bending the new hip past 90 degrees, no crossing the legs, and no twisting on it. Low impact is easier on it for good: walking, cycling, swimming, and lifting with control.',
  prolapse: 'Strength training is still good for them. Breathe out with the effort, never hold the breath or strain, and keep weights where nothing drags or bulges. Walking, cycling, and swimming instead of running and jumping. Pelvic floor exercises help, and a pelvic health physio can check them.',
  stoma: 'The risk is a hernia next to it. No straining or breath-holding, build core strength slowly, empty the bag first, drink enough, and ask the stoma nurse about a support belt. Stop for a new bulge or pain.',
  sickle: 'Ask their care team before starting anything hard. Drink plenty, keep warm, take long rests, build up slowly, and never go to exhaustion, especially in heat, cold, or at altitude. Pain, weakness, or breathlessness means stop, and severe pain, chest pain, or fever means urgent help.',
  disc: 'Keep moving, because rest makes it worse. Choose exercises that don’t bring on pain down the leg, with the back supported. Numbness between the legs, trouble peeing, or a weak leg is an emergency.',
  epilepsy: 'Exercise is good for them. Until seizures are well controlled, nobody should lift over the face or head, use a treadmill, or swim alone, so choose machines and a training partner. Tiredness, heat, missed meals, and missed medicine can set one off. Ask what triggers theirs.',
  upright: 'Start with what’s done sitting or lying: recumbent bike, rower, swimming, seated machines, floor work. Stand up slowly between exercises, drink and eat salt the way their doctor said, and keep cool. Sit down straight away when dizzy.',
  lungs: 'Getting a little breathless is normal and safe for them. Use longer rests, breathe out through pursed lips on the effort, and keep the reliever with them. Pulmonary rehab is worth asking the doctor about. Stop for chest pain or if the breath doesn’t come back within a few minutes.',
  eyes: 'Cardio and moderate weights are good for them. Never hold the breath or strain, no all-out single lifts, and nothing with the head below the heart. Their eye doctor can say more.',
  arthritis: 'Strength training helps joints. Use a range that doesn’t hurt, lighter weights with more reps, and thicker or softer grips for sore hands. Some ache is fine if it’s gone by the next day. In a flare, with hot or swollen joints, only move gently.',
  bendy: 'Strength around the joints is what helps. Slow, controlled reps, stop just short of fully straight or fully stretched, no stretching to the limit, and small steps in weight.',
  nerves: 'Exercise is one of the best things for them. Plan it for their best time of day, or when the medicine works. Keep cool, rest longer, hold on or sit when balance is poor, and check feet for sores if they’re numb. On a bad day, do half.',
  fibro: 'Start clearly below what they could do and add very little at a time. The same small amount on good and bad days works better than a lot on the good ones. Some extra ache for a day is common; if it lasts longer, do less next time.',
  iron: 'Being tired and breathless is the iron, not laziness, so go easier until it’s treated. Ask if a doctor is treating it, and never suggest iron tablets without a blood test.',
  organs: 'Training usually helps, and heavy fatigue on some days is normal. How much protein, salt, and fluid is for their care team to say, so never set those.',
  everyday: 'It doesn’t change the training plan.',
  rest: 'A doctor or physio said no training for now, so the plan waits. Ask why, for how long, and what they may still do, such as walking or swimming. What the doctor allowed is fine, and worth planning.',
  held: 'Weights stay where they are, and sessions are a little shorter, until a doctor or physio says they can train normally. Ask exactly what they were told to avoid, and save those movements with report_limit.',
  bleeding: 'Lifting and cardio are usually fine, and good for them. What matters is falls and knocks, so no contact sports and nothing they could fall from. A blow to the head needs a hospital check even if they feel fine. A swollen, hot joint, a big bruise without a reason, or bleeding that doesn’t stop is one for the doctor. With haemophilia, ask what their care team said about heavy lifting.',
  fusion: 'Ask when it was and what the surgeon or physio allows now. The fused part doesn’t bend, so the hips and the parts next to it do more. Keep the back still and supported: machines, chest-supported rows, leg press with the lower back flat, walking. New numbness, a weak leg, or trouble peeing is an emergency.',
  cord: 'Ask what they can move and feel, how steady they sit, and what their rehab team allows, and save what they can’t use as cannotUse in save_details. Watch the skin for sores, keep cool, and look after the shoulders, because they do everything. With an injury at chest height or above, a sudden pounding headache with sweating or a red face is an emergency.',
  sight: 'All the usual training works. Machines and cables are easiest to learn, and the same place and order every time helps. Describe movements by touch and feel, never by “look at the picture”, and say weights and settings out loud. Running works with a guide or on a treadmill with a rail.',
  dizzy: 'Seated and supported exercises first, and hold on to something for standing ones. Move the head slowly, and get up from the floor or bench in steps. Stop when it spins. New or sudden dizziness with a headache, double vision, or weakness is an emergency.',
  other: 'This coach doesn’t know what it means for training, so never tell them it changes nothing. Ask once what it stops them from doing and what a doctor or physio said about exercise. Save exercises to leave out with report_limit, and what they can’t use for good as cannotUse in save_details. Until they’ve answered, keep it easy.',
};
// A line for the common ones, picked by their own words.
const everyday = [
  [/menopaus/i, 'Around menopause, lifting matters even more, for muscle and bones. Hot flushes and bad sleep make some days harder, so adjust those days.'],
  [/pcos|polycystic/i, 'With PCOS, lifting, walking, and enough protein help more than strict diets. Weight can move slowly, and that isn’t their fault.'],
  [/thyroid|hashimoto/i, 'With treated thyroid problems, training works normally. Unusual tiredness or weight change is a reason to have the levels checked.'],
  [/cholesterol/i, 'Regular cardio, lifting, oats, beans, and less saturated fat all help cholesterol. Muscle pain all over while on statins is one for the doctor.'],
  [/depress|anxiety|panic|bipolar|ptsd/i, 'Moving helps, and so does making it small: ten minutes counts. Never use guilt, celebrate showing up, and ask kindly how they are. If they talk about not wanting to live, put training aside and help them reach someone now.'],
  [/deaf|hearing/i, 'Being deaf or hard of hearing doesn’t change what they can do. Write cues down, and never rely on sounds such as a timer.'],
  [/adhd|autis/i, 'Keep it simple: one clear next step, the same routine, and short sessions when focus is low.'],
  [/migraine/i, 'Drink and eat before training, warm up slowly, and skip it during an attack. A sudden, worst-ever headache is an emergency.'],
  [/scoliosis/i, 'With scoliosis, all the usual exercises are fine. One-sided work helps when sides differ in strength.'],
  [/endometriosis/i, 'On painful days, walking, stretching, or a rest is fine. Plan the harder sessions for the better weeks.'],
  [/ibs|irritable|crohn|colitis|ibd|reflux|gerd/i, 'Leave two to three hours after a big meal, and learn which foods upset them. In a Crohn’s or colitis flare, rest and see the doctor.'],
  [/intoleran|coeliac|celiac|allerg/i, 'Save the food itself under allergies in save_details, so meal ideas leave it out.'],
  [/sickle/i, 'With sickle cell trait, build up slowly, drink enough, and don’t go all-out in heat or at altitude. Cramping, weakness, or breathlessness that comes early means stop and rest.'],
  [/dizz|light-?headed/i, 'Getting dizzy from standing up is often too little water, food, or sleep. Get up in steps, sit between sets, and don’t stop suddenly after a hard set or run. If it keeps happening, or they take medicine, a doctor should check it. Fainting, or dizziness with chest pain, means no training until a doctor has seen them.'],
  [/low blood pressure/i, 'Stand up slowly, drink enough, and don’t stop suddenly after a hard set or run.'],
  [/apno?ea|insomnia/i, 'After bad nights, tell the coach how they slept and it makes the session easier.'],
];

const longAgo = /\b(?:years? ago|(?:[4-9]|1\d|2\d|four|five|six|seven|eight|nine|ten|eleven) months? ago|in (?:19|20)\d\d|(?:fully|completely) (?:healed|recovered)|used to|as a (?:child|kid))\b/;

const youngOnce = /\b(?:as a (?:teen\w*|young \w+|student)|when i was (?:\d+|young\w*|little|small|an? \w+|in (?:school|college|high school))|(?:back )?in (?:high |middle |primary )?school|ages ago|a long time ago)\b(?!.*\b(?:again|still|now|since|lately|recently|this week|today|yesterday)\b)/;

// What each warning sign can be, and how fast they need help. The first that fits is the one to say.
const warnings = [
  { words: /\bsudden\w*\b[^.]{0,30}\b(?:weak\w*|numb\w*|paraly\w*|can't (?:move|feel|lift|use))\b[^.]{0,30}\b(?:hands?|arms?|legs?|foot|side|face)\b|\b(?:hand|arm|leg|foot|side|face)\b[^.]{0,20}\b(?:went|goes|is|feels?|became|gone|got|turned)?\b[^.]{0,12}\bsuddenly\b[^.]{0,20}\b(?:weak|numb|dead|limp|heavy)\b|\b(?:hand|arm|leg|foot|side|face)\b (?:\w+ ){0,2}(?:weak|numb|dead|limp) (?:all of a sudden|suddenly|out of nowhere)\b/, advice: 'Sudden weakness or numbness on one side can be a stroke. They need to call the emergency number now, even if it goes away again. No training.' },
  { unless: /\b(?:blood|needles?|injections?)\b/, words: /\b(?:feel\w*|felt) (?:like )?(?:i'm |i am |i was |i |as if i'm |as if i )?(?:just )?(?:going to|gonna|about to|might|could|will|would|nearly|almost) (?:pass(?:ed|ing)? out|faint(?:ed)?|black(?:ed)? out|collapse[d]?)\b|\b(?:i'm|i am|i was) (?:going to|gonna|about to) (?:pass out|faint|black out|collapse)\b|^(?:i )?(?:nearly|almost) (?:passed out|fainted|blacked out|collapsed)\b/, advice: 'If it’s now: sit or lie down with the legs up, sip some water, and have someone stay with them. With chest pain, breathlessness, confusion, or a racing heart, or if it doesn’t pass within a few minutes, call the emergency number. No more training today. If it came during exercise, or happened before, a doctor comes before the next session.' },
  { words: /\bface\b[^.]{0,20}\b(?:droop\w*|hang\w*|sagg\w*)\b|\bslurr\w* (?:my )?(?:speech|words)\b|\b(?:can't|cannot|trouble|hard to) speak\w* (?:properly|suddenly)\b/, advice: 'This can be a stroke. They need to call the emergency number now, even if it goes away again. No training.' },
  { words: /\bworst (?:ever )?headache\b|\bheadache of my life\b|\b(?:sudden|thunderclap|exploding|explosive)\w* (?:\w+ )?headache\b|\bheadache\b[^.]{0,20}\b(?:came on )?suddenly\b/, advice: 'A sudden or worst-ever headache can be bleeding in the head. They need emergency help now, not after the session.' },
  { words: /\bheadaches?\b[^.]{0,30}\b(?:when(?:ever)?|during|while|every time|as soon as)\b[^.]{0,20}\b(?:squat\w*|lift\w*|dead ?lift\w*|press\w*|bench\w*|strain\w*|train\w*|exercis\w*|work(?:ing)? out|run\w*|push\w*|sex)\b/, advice: 'A headache that comes with effort is often harmless, but the first ones need a doctor’s look, today if it came suddenly or is very strong. No heavy lifting, straining, or holding the breath until then. With a stiff neck, vomiting, confusion, or weakness, it’s an emergency.' },
  { words: /\b(?:cough\w*|vomit\w*|throw\w*|threw|spit\w*)\b[^.]{0,12}\bblood\b/, advice: 'They need medical help today. If it’s more than a few streaks, or comes with chest pain, dizziness, or trouble breathing, it’s an emergency.' },
  { words: /\b(?:black|tarry)\b[^.]{0,12}\b(?:stools?|poo\w*|shit)\b|\b(?:stools?|poo\w*|shit) (?:is|are|was|looks?) (?:\w+ )?(?:black|tarry)\b|\bblood\b[^.]{0,15}\b(?:stools?|poo\w*|shit|toilet|urine|pee|wee)\b|\bbleeding from (?:my|the) (?:bottom|bum|butt|rectum)\b|\bpee\w* blood\b/, advice: 'A doctor should see them before they train again. Black, tar-like stool, a lot of blood, or feeling faint is an emergency. A little bright red blood on the paper is often a small tear or piles, but still worth having checked.' },
  { unless: /^(?!.*\b(?:sore|swoll?en|weak\w*|muscles?|brown|cola|coke|workout|training|trained|crossfit|gym|after (?:leg|a hard))\b).*\b(?:beets?|beetroot|blackberr\w*|vitamins?|b12|riboflavin|antibiotics|(?:drank|drink|drinking|drunk) (?:too |very |so )?(?:little|barely)|(?:barely|hardly|haven't|didn't|not) (?:drank|drunk|drink|drinking|had)|not enough water|dehydrat\w*|first thing|in the mornings?)\b/, words: /\brhabdo\w*\b|\b(?:dark|brown|cola|coke|tea|red)(?:[- ]?colou?red)?(?: brown)? (?:urine|pee|wee|piss)\b|\b(?:urine|pee|wee|piss)\b[^.]{0,15}\b(?:dark(?! yellow)|brown|cola|coke|tea|red)\b/, advice: 'After hard training, dark or brown urine can mean that muscle is breaking down, which can hurt the kidneys. They need a doctor or hospital today, above all with very sore, weak, or swollen muscles. No training, and no painkillers such as ibuprofen, until it’s checked.' },
  { words: /\b(?:calf|leg|thigh)\b(?=.*\b(?:swoll?en|swelling)\b)(?=.*\b(?:warm|hot|red|flight|flying|one side|only one|for no reason)\b)|\b(?:swoll?en|swelling)\b(?=.*\b(?:calf|leg|thigh)\b)(?=.*\b(?:warm|hot|red|flight|flying|one side|only one|for no reason)\b)/, advice: 'One swollen, warm, or red leg can be a blood clot. They need to see a doctor today. No training and no massage of that leg. Sudden breathlessness, chest pain, or coughing blood means calling the emergency number.' },
  { words: /\bpalpitations?\b|\bheart\b[^.]{0,15}\b(?:skip\w*|flutter\w*|irregular\w*|misses|missing|out of rhythm)\b|\bheart\b[^.]{0,15}\b(?:rac\w*|pound\w*)\b[^.]{0,25}\b(?:rest\w*|sit\w*|ly(?:ing)?|lie|no reason|nowhere|bed|sudden\w*)\b|\birregular heart ?beat\b/, advice: 'Skipped beats are often harmless, from coffee, stress, or bad sleep, but a doctor should hear about it before hard training. If it comes during exercise, lasts for minutes, or comes with chest pain, breathlessness, or fainting, they need help right away.' },
  { words: /\b(?:short of breath|breathless|out of breath|can't breathe|cannot breathe|can't catch my breath|trouble breathing|hard to breathe)\b(?=.*\b(?:at rest|resting|sitting|sit still|when i sit|just sit|lying|lie down|doing nothing|in bed|at night|suddenly|all the time)\b)|\bsudden\w* (?:short of breath|breathless)\b/, advice: 'Being out of breath without effort needs a doctor today. If it came suddenly, gets worse, or comes with chest pain or blue lips, they need to call the emergency number now.' },
  { words: /\bback\b(?=.*\b(?:(?:control|hold|empty|lost|losing|leak\w*|trouble|problems?|numb)\b[^.]{0,20}\b(?:bladder|bowels?|pee|wee)|(?:bladder|bowels?)\b[^.]{0,20}\b(?:control|leak\w*|trouble|problems?|weak|numb|doesn't|not working|stopped)|can't (?:pee|wee|feel)|numb\w*[^.]{0,20}\b(?:groin|saddle|between my legs|genitals|bottom|bum)|(?:wet|soiled) myself)\b)|\bnumb\w*\b[^.]{0,20}\b(?:between my legs|groin|saddle|genitals)\b/, advice: 'Back trouble together with a bladder or bowel that doesn’t work normally, or numbness between the legs, can be pressure on the nerves in the spine. They need a hospital now, today, not a doctor’s appointment next week. No training.' },
  { words: /\b(?:confus\w*(?! (?:about|by|with|how|what|which|why))|disorient\w*|delirious|stopped sweating|not sweating)\b(?=.*\b(?:run|ran|running|race|marathon|ride|heat|hot|sun|sauna|dehydrat\w*|training|workout)\b)|\b(?:run|ran|running|race|marathon|ride|heat|hot|sun|sauna|dehydrat\w*|training|workout)\b(?=.*\b(?:confus\w*(?! (?:about|by|with|how|what|which|why))|disorient\w*|delirious|stopped sweating|not sweating)\b)|\bheat ?stroke\b/, advice: 'Confusion, or no sweat, during or after effort in the heat can be heatstroke. Call the emergency number now, get them into the shade, take clothes off, and cool them with water. Afterwards, no training until a doctor has seen them.' },
  { words: /\b(?:vision|sight|eyes?)\b[^.]{0,20}\b(?:blurr\w*|double|black|dark|tunnel\w*|disappear\w*|went|goes|gone)\b(?=.*\b(?:squat\w*|lift\w*|dead ?lift\w*|press\w*|bench\w*|train\w*|exercis\w*|workout|run\w*|set)\b)|\b(?:lost|losing|lose) (?:my )?(?:vision|sight)\b|\bdouble vision\b|\bsee(?:ing)? double\b/, advice: 'Often it’s from holding the breath and the blood pressure jumping, but vision that blurs, doubles, or goes needs a doctor’s look before more heavy lifting. If it’s there now, doesn’t come back, or comes with a headache, weakness, or trouble speaking, it’s an emergency.' },
  { words: /\bseizures?\b/, advice: 'After a seizure, no training until a doctor has seen them, and no driving, swimming, or heights. A first one, one over five minutes, or several in a row is an emergency. With known epilepsy, rest for a few days, and let their doctor say when to start again.' },
  { unless: /\b(?:menopaus\w*|hormon\w*|antidepress\w*)\b/, words: /\b(?:night sweats|(?:fever|temperature)[^.]{0,20}\bfor (?:\w+ )?weeks)\b|\bsweat\w* at night\b(?=.*\b(?:fever|weight|weeks)\b)/, advice: 'Fever or night sweats that go on for weeks need a doctor this week, before any training plan. Rest until then. This isn’t an ordinary cold.' },
  { words: /\b(?:sudden\w*|severe|terrible|unbearable)\b[^.]{0,20}\b(?:testic\w*|balls?|scrotum)\b(?! (?:game|sport))|\b(?:testic\w*|scrotum)\b[^.]{0,25}\b(?:sudden\w*|severe|unbearable)\b/, advice: 'Sudden, strong pain in a testicle is an emergency: within hours it can be too late to save it. They need a hospital now.' },
  { words: /\b(?:skin|eyes)\b[^.]{0,15}\b(?:yellow\w*)\b(?! teeth)|\byellow (?:skin|eyes)\b|\bjaundice\b/, advice: 'Yellow skin or eyes means the liver needs checking. A doctor should see them today, and no training, alcohol, painkillers, or supplements until then.' },
  { words: /\b(?:calf|leg)\b(?=.*\b(?:pain\w*|hurts?|ach\w*|sore)\b)(?=.*\b(?:(?:long|hour) flight|flying|plane)\b)|\bpain\w*\b[^.]{0,12}\b(?:calf|leg)\b(?=.*\b(?:(?:long|hour) flight|flying|plane)\b)/, advice: 'Pain in one calf after a long flight can be a blood clot. They need to see a doctor today. No training and no massage of that leg until then. Sudden breathlessness, chest pain, or coughing blood means calling the emergency number.' },
  { food: true, words: /\b(?:los(?:t|ing)|dropp(?:ed|ing))\b(?!.*\b(?:from|by|with|through|thanks to|because of) (?:just |only |all the |more )?(?:walk|run|train|lift|exerc|cycl|swim|work|eat|cut|sport|gym|dog))(?=[^.]*\b(?:weight|kg|kilos?|pounds?|lbs?|stone)\b)[^.]*\b(?:without (?:trying|dieting|meaning to|changing (?:anything|what|my diet))|for no reason|no idea why|unintentionally|can't explain)\b|\b(?:unexplained|unintentional|unintended) weight loss\b/, advice: 'Losing weight without trying needs a doctor before any plan. Don’t celebrate it, and no diet until they know why. If they feel well, walking is fine.' },
];
// Checked as a whole, because the signs often come in a list: “swollen calf, warm and red”.
export function warningIn(text) {
  const whole = text.toLowerCase().replace(/’/g, "'");
  // Only what is about them, and lately. A father's stroke doesn't hide their own chest pain.
  const words = aboutOthers.test(whole) ? whole.split(clauses).filter(part => !aboutOthers.test(part)).join('. ') : whole;
  if (!words.trim() || longAgo.test(words)) return null;
  return warnings.find(entry => { const found = words.match(entry.words); return found && !entry.unless?.test(words) && !denied.test(words.slice(0, found.index)); }) ?? null;
}

// Nobody should find out weeks later what someone wrote next to their squats.
const noWish = /\b(?:don't|do not|didn't) (?:\w+ )?want to (?:live|be alive|be here|exist|go on|wake up)(?: any ?more)?\b|\b(?:kill|harm\w*|cutting) myself\b(?! (?:shav\w*|cook\w*|on|with the))|\b(?:want(?:ed)? to|going to|gonna|thinking (?:of|about)|feel like|urge to) (?:\w+ )?(?:hurt\w*|cut\w*) myself\b|\bend (?:it all|my life|things for good)\b|\bsuicid\w*|\bno (?:reason|point) (?:to|in) liv\w*|\bbetter off (?:dead|without me)\b|\bwish i (?:was|were) (?:dead|not here)\b|\bwant(?:ed)? to die\b(?! (?:after|during|from|on|in the last|halfway|at the end|when|by|doing)\b)|\bcan't go on\b(?! (?:with|like this with|after))|\bnicht mehr leben\b|\bumbringen\b|\bno quiero (?:vivir|seguir viviendo)\b|\bplus envie de vivre\b|\bne veux plus vivre\b|\bnon voglio più vivere\b|\bnão quero (?:mais )?viver\b|\bniet meer leven\b|\bnie chc\S* (?:już )?żyć\b|\bje+na nahi\b|जीना नहीं|मरना चाह/;
const aboutLimits = /\b(?:squats?|legs?|leg day|burpees|set|sets|reps?|cardio|workout|wod|class|run|hills?|sprints?)\b/;
const purged = /\b(?:threw up|throw up|vomit\w*|puk\w*|sick)\b[^.]{0,30}\bon purpose\b|\b(?:made|make|making) myself (?:throw up|sick|vomit|puke)\b|\bpurg(?:e|ed|ing)\b|\blaxatives?\b/;
const low = /\b(?:pointless|hopeless|worthless)\b|\b(?:cried|crying|in tears)\b|\bno (?:motivation|energy|joy|interest) (?:at all|for anything|left|in anything)\b|\b(?:depressed|so down|really down|can't cope|burn(?:ed|t) out|hate (?:myself|my body))\b/;
// What needs an answer before anything about training, whether it's next to a workout or in a check-in.
export function seriousInNote(note) {
  const words = note.toLowerCase().replace(/’/g, "'");
  if (aboutOthers.test(words)) return null;
  const wish = words.match(noWish);
  if (wish && !(/want(?:ed)? to die|kill myself/.test(wish[0]) && aboutLimits.test(words)) && !/\b(?:didn't|not|almost|don't) (?:want to )?$/.test(words.slice(0, wish.index))) return { first: 'The note says “' + note + '”. This comes before everything else, and training talk stops. Be warm and take it seriously. Ask plainly whether they’re thinking of ending their life or hurting themselves, and whether they’re safe right now. Ask them to call their local emergency number or a crisis line now, and to stay with someone they trust.' };
  if (purged.test(words) && !/\b(?:not|never|didn't|no) (?:\w+ )?(?:on purpose|purg)/.test(words)) return { first: 'The note says “' + note + '”. Talk about that first, kindly and without judging. Don’t praise any weight loss or bring up calories. Report it with report_limit, kind health, in their words, and gently suggest a doctor or an eating disorder helpline. Fainting, a racing or uneven heartbeat, or blood needs a doctor today.' };
  return low.test(words) && !/\b(?:happy tears|cr(?:ied|ying) (?:of|with) (?:joy|laugh\w*)|no longer|not) /.test(words) ? { ask: 'The note says “' + note + '”. Ask how they are before any numbers, and listen. A bad day needs nothing but kindness and an easy session, or a walk. If it’s been like this for two weeks or more, or they can’t enjoy anything, suggest talking to a doctor or someone they trust. If they say they can’t go on, ask plainly if they’re safe.' } : null;
}

// What someone writes next to a workout happened while training, so less has to be said than elsewhere.
const duringTraining = /\b(?:nearly|almost|about to|felt like|thought i(?:'d| would| was going to)?|just) (?:\w+ )?(?:pass(?:ed|ing)? out|faint\w*|black(?:ed|ing)? out)\b|\b(?:passed|blacked) out\b|\bfainted\b|\bchest (?:pains?|tightness|pressure|hurts?|felt tight)\b(?! (?:when|while|on|from|during|after) (?:i )?(?:\w+ )?(?:bench\w*|press\w*|push-?ups?|dips?|fl(?:y|ys|yes|ies)))|\b(?:pain|pressure|tightness) (?:in|on) (?:my |the )?chest\b/;
export function signInNote(note) {
  const words = note.toLowerCase().replace(/’/g, "'");
  const found = words.match(duringTraining);
  if (found && !aboutOthers.test(words) && !denied.test(words.slice(0, found.index)) && !/\b(?:doms|sore|from (?:the )?(?:bench|flys?|flyes|dips|push-?ups))\b/.test(words)) return 'Nearly fainting or pain in the chest while training needs a doctor before the next session. Ask what happened and whether it’s gone. If there’s still chest pain, breathlessness, or confusion, they need to call the emergency number now.';
  const warned = warningIn(note)?.advice;
  if (warned || aboutOthers.test(words)) return warned ?? null;
  const fits = pattern => { const at = words.match(pattern); return at && !denied.test(words.slice(0, at.index)); };
  // A pop that changed nothing is a joint clicking.
  if (fits(tornNow) && words.replace(painFree, '') === words && !/\b(?:felt (?:great|good|better|fine)|pr popped|veins? popp\w*|photos?|pictures?|pics?|selfie|usual|always|years? ago|last year)\b/.test(words)) return 'A pop, a snap, or a tear in the middle of a lift can be a torn muscle, tendon, or ligament. Ask now: is it swollen, bruised, weak, or unstable, and can they use it normally? If any of that is true, a doctor should see it today, and nothing loads it until then. If it did happen, save it with report_limit, kind injury.';
  if (fits(/\b(?:dizz\w*|light-?headed\w*|woozy|saw stars|seeing stars|room (?:was )?sp[iu]n\w*)\b/)) return 'Ask when it came and how long it lasted. Standing up after a hard set is often too little water, food, or breath: get up slowly and sit between sets. With chest pain, a racing or skipping heart, fainting, or if it keeps coming back, a doctor comes before the next session.';
  return null;
}
const spotWords = '(?:ankle|foot|heel|toe|knee|hip|groin|(?:lower |upper )?back|shoulder|neck|elbow|wrist|hand|finger|thumb|forearm|shin|achilles|hamstring|rib|knee ?cap|chest|pec)s?';
const sinew = '(?:bi?ceps|triceps|pecs?|chest|hamstrings?|quads?|calf|groin|back|shoulder|knee|muscles?|tendon|ligament|achilles|hip|elbow|wrist|ankle|ab|lat)s?';
const tornNow = new RegExp('\\b(?:heard|felt|feel|hear)\\b[^.]{0,20}\\b(?:pop|snap|rip|tear)(?:ped|ped out|ping)?\\b(?! (?:music|songs?|quiz|concert|radio|art|stuff|hits?))|\\b(?:tore|ripped|snapped|ruptured)\\b[^.]{0,25}\\b' + sinew + '\\b|\\b' + sinew + ' (?:just |suddenly )?(?:popped|snapped|tore|gave (?:way|out)|ripped)\\b|\\bsomething (?:\\w+ )?(?:popped|snapped|tore|ripped|gave way)\\b');
const hurtSpot = new RegExp('\\b' + spotWords + '\\b[^.]{0,15}\\b(?:hurts?|hurting|painful|aching|ached|killing me|in pain|pain|playing up|acting up|bothered|bothering|twinge[ds]?|tweaked|flar\\w+ up)\\b|\\b(?:pain|twinge|sharp pain|stabbing) (?:in|on|at) (?:my |the |one )?(?:left |right )?' + spotWords + '\\b|\\b(?:tweaked|hurt|strained|pulled) (?:my |the )?(?:left |right )?' + spotWords + '\\b|\\b(?:elbow|knee|shoulder|wrist|ankle|hip|achilles)s? (?:(?:is|are|was|were|felt|feels|got|a|an?|bit|little|tad|slightly|really|quite|pretty|very|still|so) )*sore\\b');
// The same in other languages. Sore muscles have their own words there.
const hurtsElsewhere = /\btut (?:\S+ )?weh\b|\btun (?:\S+ )?weh\b|schmerz|\bme duelen?\b|\bdolor\b|\bmal (?:au|à la|à l'|aux)\b|\bdouleur|\bfa(?:nno)? male\b|\bdolore\b|\bdói\b|\bdoem\b|\bdor (?:n[oa]s?|de|em)\b|\bdoet (?:\S+ )?(?:pijn|zeer)\b|\bpijn\b|\bboli\b|\bból\b|\bdard\b|दर्द/;
const fineElsewhere = /\b(?:kein\w*|ohne|sin|sans|senza|nessun\w*|sem|geen|zonder|bez|nahi|nahin|nicht|no|pas|non|não|niet|nie)\b|नहीं|muskelkater|agujetas|courbatures|spierpijn|zakwas/;
// A sore joint in a note isn't an alarm, but the next session should know.
export function painInNote(note) {
  const words = note.toLowerCase().replace(/’/g, "'");
  if (hurtsElsewhere.test(words) && !fineElsewhere.test(words)) return true;
  const found = words.match(hurtSpot);
  return Boolean(found) && !aboutOthers.test(words) && !denied.test(words.slice(0, found.index)) && words.replace(painFree, '') === words && !/\b(?:doms|sore from|from yesterday|gone|better|less|no more|disappeared|went away|last (?:week|month|year)|years? ago|used to|so (?:it|that) (?:doesn't|won't)|to avoid|in case)\b/.test(words);
}

// Reads a condition from plain English. The AI names it for every other language.
export function readCondition(text, reported = false) {
  for (const part of monthsAsAgo(notMine(text.toLowerCase().replace(/’/g, "'"))).split(clauses)) {
    if (aboutOthers.test(part)) continue;
    const found = Object.entries(conditions).find(([name, { words, always, reported: only }]) => {
      if ((only && !reported) || (name === 'recent surgery' && stillAhead.test(part))) return false;
      // Fainting once at school isn't a heart problem today.
      if (name === 'chest pain or fainting' && youngOnce.test(part)) return false;
      const match = words && part.match(words);
      // A heart attack matters however long ago it was.
      return match && !denied.test(part.slice(0, match.index)) && (always || name === 'heart attack or stroke' || name === 'heart condition' || !longAgo.test(part));
    });
    if (found) return found[0];
  }
  return null;
}

// Things that are over in a day or a few. Saved as a condition they'd hold food and weights back for good.
const passing = [
  { reason: 'too much heat', rest: 3, words: /\bsun ?stroke\b|\bheat (?:exhaustion|sickness|illness)\b|\b(?:too much sun|overheated)\b/, advice: 'Shade, rest, and plenty to drink, with some salt in the food. No training for about two days after they feel normal again, then an easy session somewhere cool, and out of the midday heat for a week. Confusion, a very high temperature, fainting, or vomiting that doesn’t stop is an emergency.' },
  { words: /\b(?:dark|red|pink|reddish)\b[^.]{0,15}\b(?:urine|pee|wee|piss)\b|\b(?:urine|pee|wee|piss)\b[^.]{0,15}\b(?:dark\w*|red|pink|reddish)\b/, advice: 'Too little water makes it dark yellow, and beets, some vitamins, and some medicines color it too. A few glasses over the next hours should clear it. If it’s brown or like cola, comes with very sore, weak, or swollen muscles, or isn’t clear by tomorrow, they need a doctor the same day.' },
  { reason: 'giving blood', rest: 1, words: /\b(?:gave|given|giving|give|donat\w+)\b[^.]{0,20}\b(?:blood|plasma|platelets)\b|\bblood (?:donation|drive)\b/, advice: 'No lifting or hard cardio for the rest of the day, plenty to drink, and a proper meal. Lying down helps if they feel faint. Tomorrow a normal session is fine if they feel well. Hard runs and rides can feel harder for a few weeks.' },
  { words: /\bvaccin\w*\b|\b(?:flu|covid|tetanus|travel|booster) (?:shot|jab|booster)\b|\b(?:got|had|have) (?:my |a |the )?(?:jab|booster)\b/, advice: 'If they feel fine, normal training is fine, a bit easier today. A sore arm for a day or two is normal, so leave out what bothers it. With fever or aching all over, rest: use plan_break with kind sick. Chest pain, a racing heart, or breathlessness in the days after needs a doctor right away.' },
  { words: /\b(?:tattoo\w*|piercing|pierced)\b/, advice: 'For about a week, leave out what stretches, rubs, or presses on it, and wipe down equipment first. No swimming, sauna, or hot tub until it has healed, about two to three weeks. The rest of the body can train as usual. Red, hot, or swollen skin that gets worse needs a doctor.' },
  { words: /\bhung ?over\b|\bhangover\b/, advice: 'Water, food, and a walk do more today than training. If they still want to, pass energy low to get_today for a short, easy session, and nothing heavy over the head or face. No lecture.' },
  { reason: 'the tooth', rest: 2, words: /\b(?:tooth|teeth|molar)\b[^.]{0,25}\b(?:out|pulled|removed|extract\w*)\b|\b(?:pulled|removed|extract\w*|took out)\b[^.]{0,20}\b(?:tooth|teeth|molar)\b|\btooth extraction\b/, advice: 'No lifting, hard cardio, or bending over for two or three days, because the pressure can start the bleeding again. Then easy for a few days. Their dentist’s advice comes first, above all after a wisdom tooth. Bleeding that doesn’t stop, fever, or pain that gets worse means calling the dentist.' },
  { words: /\bsunburn\w*\b/, advice: 'Drink plenty, stay in the shade, and train inside if they feel fine. Leave out what rubs on it, such as a barbell on burnt shoulders. With blisters over a large area, fever, or feeling sick, they should rest and ask a doctor.' },
  { small: true, words: /\bblisters?\b|\bcracked (?:heels?|hands?|skin)\b|\b(?:torn|ripped|tore|broke) (?:a |my |the )?(?:callus\w*|callous\w*|hands?)\b|\b(?:callus\w*|callous\w*) (?:tore|ripped|came off|open)\b/, advice: 'Clean it and cover it. For a few days, use what doesn’t rub: machines, straps, or gloves for a hand, a bike or rower for a foot. Red, hot, or with pus means a doctor should look.' },
  { small: true, words: /\bcramp(?:s|ed|ing|y)?\b[^.]{0,20}\b(?:calf|calves|legs?|foot|feet|toes?|hamstrings?|thighs?|hands?)\b|\b(?:calf|calves|legs?|foot|feet|toes?|hamstrings?|thighs?|hands?)\b[^.]{0,15}\bcramp(?:s|ed|ing|y)?\b/, advice: 'Stretch it gently and walk it off. The muscle can be tender for a day, so start lighter if it is, and train as usual. Enough water and food with salt on hot days helps. A leg that stays swollen, warm, or red is something else and needs a doctor today.' },
  { small: true, reason: 'the black eye', rest: 1, words: /\bblack eye\b/, advice: 'Cool it, and nothing heavy or upside down today. Then training is fine when it feels normal. Blurred or double vision, a headache that gets worse, vomiting, or an eye that won’t move or open needs a hospital today.' },
  { small: true, words: /\b(?:bee|wasp|insect|mosquito|bug|spider|tick) (?:stings?|bites?|bit)\b|\b(?:stung|bitten) by an? (?:bee|wasp|insect|mosquito|bug|spider|tick)\b/, advice: 'With only a sore, itchy spot, training is fine. Trouble breathing, a swollen face or throat, or feeling faint is an emergency. After a tick, watch for a red ring in the next weeks, and see a doctor if one comes.' },
  { small: true, reason: 'the knock to the head', rest: 1, words: /\b(?:hit|banged|bumped|knocked) my head\b/, advice: 'No training today, and tomorrow only if they feel completely normal. A headache that gets worse, vomiting, confusion, sleepiness, or trouble seeing means a hospital now, also when it starts a day later. With any of these signs, tell the coach.' },
  { words: /\bmassage\b|\bcupping\b|\bacupuncture\b/, advice: 'Normal training is fine. After a deep one, muscles can be tender for a day, so go a little lighter if it bothers them.' },
  { words: /\b(?:period|menstrual) (?:cramps?|pains?)\b|\bcramps? (?:from|because of|with) my period\b|\b(?:on|got|started) my period\b/, advice: 'Training is fine and often helps. If they don’t feel like it, pass energy low to get_today, or rest. Ask once if they want it counted, and save the first day with log_day. If the pain keeps them from normal days, a doctor can help.' },
  { reason: 'the examination', rest: 1, words: /\b(?:colonoscopy|endoscopy|gastroscopy)\b/, advice: 'Rest for the day, above all after a sedative, and eat and drink normally again first. Tomorrow a normal session is fine if they feel well, unless the hospital said something else, such as after removing a polyp.' },
  { words: /\bblood (?:test|work|draw)\b/, advice: 'Fine to train after eating and drinking something. Keep that arm out of heavy pulling for a few hours.' },
  { reason: 'the migraine', rest: 1, words: /\b(?:have|having|got|woke up with|fighting|feel) (?:a|another|this) (?:\w+ )?migraine\b|\bmigraine (?:attack|today|right now|now|this morning|tonight|coming)\b/, advice: 'No training during it: rest somewhere dark and quiet, and drink. Tomorrow start easy if it’s gone. A sudden, worst-ever headache, or one with weakness, trouble speaking, or a stiff neck and fever, is an emergency.' },
  { reason: 'the nosebleed', rest: 1, words: /\bnose ?bleeds?\b|\bnose (?:is |was |started |keeps )?bleeding\b/, advice: 'Sit, lean forward, and pinch the soft part of the nose for 10 to 15 minutes. No lifting, hard cardio, or hanging upside down for the rest of the day, because it can start again. If it doesn’t stop, is very heavy, or came after a blow to the head, they need medical help. If it keeps coming back, above all while lifting, have the blood pressure checked.' },
  { words: /\bconstipat\w*\b/, advice: 'Training is fine, and a walk often helps. Breathe out on the effort instead of holding the breath, and drink enough. More fibre from fruit, oats, beans, and vegetables, step by step. If it lasts more than two or three weeks, or there’s blood or strong pain, a doctor should look.' },
  { words: /\b(?:slept|sleep|got|had|only)\b[^.]{0,25}\b(?:[0-5]|one|two|three|four|five)(?:[.,]5| and a half)? ?(?:h|hrs?|hours?)\b|\b(?:bad|short|awful|rough) night\b|\bslept (?:badly|terribly|poorly|awfully)\b|\b(?:didn't|couldn't|did not|could not) sleep\b|\bno sleep\b/, advice: 'Pass sleepHours to get_today, and today’s session gets shorter and lighter. Resting is fine too. If most nights are like this, save the usual hours with log_day and talk about sleep first.' },
  { words: /\b(?:exams?|finals|deadlines?|work|wedding|moving|school|uni\w*)\b[^.]{0,15}\bstress\w*|\bstress\w*\b[^.]{0,25}\b(?:exams?|finals|deadlines?|work|wedding|moving|school|uni\w*)\b|\b(?:so|very|really|too|pretty) stressed\b|\bstressful (?:day|week|time|month)\b/, advice: 'Training helps with stress, as long as it doesn’t become one more thing to manage. Offer shorter sessions with minutes, or an easy week with plan_break, and leave the diet and any big changes for later. If it doesn’t pass or they feel hopeless, someone to talk to matters more than training.' },
  { words: /\bdentists?\b|\bdental (?:appointment|check\w*|cleaning)\b|\b(?:tooth )?filling\b/, advice: 'A check, a cleaning, or a filling changes nothing. After an injection, wait until the numb feeling is gone. If a tooth comes out, tell the coach, because that needs two or three quiet days.' },
  { words: /(?<!side )\b(?:stitches|sutures)\b/, advice: 'Until the stitches are out and it has closed, usually one to two weeks, leave out what pulls on it, rubs it, or presses on it. Save that with report_limit, kind movement, with the area. No swimming or sauna. The rest of the body can train. Red, hot, pus, or a wound that opens needs a doctor. What the doctor said about lifting comes first.' },
  { words: /\bcontact lens(?:es)?\b|\bnew (?:glasses|lenses)\b/, advice: 'It changes nothing about training. Glasses can slip when sweating, and a strap helps. No contact lenses while swimming without goggles.' },
  { words: /\b(?:got|have|getting|new|my|wear) (?:\w+ )?braces\b|\b(?:invisalign|retainer)\b/, advice: 'Training is fine. Contact sports need a mouthguard made for braces. For the first days, soft food is easier: yoghurt, eggs, oats, soup, fish, lentils. Offer get_meal_ideas with that.' },
  { words: /\b(?:a|bad|slight|mild|dull) headache\b/, advice: 'Water, something to eat, and fresh air first. If it’s mild, pass energy low to get_today for an easy session, and stop if it gets worse. No training after a blow to the head. A sudden, worst-ever headache, or one with fever and a stiff neck, is an emergency.' },
  { small: true, words: /\b(?:see|seeing|saw) (?:stars|spots)\b/, advice: 'A second or two of stars after a heavy set or standing up fast is common, from holding the breath or blood pressure that dips. Breathe out on the way up, rest sitting down between sets, and drink and eat enough. If it happens often, lasts longer, or they feel they could faint, no heavy lifting until a doctor has had a look.' },
  { reason: 'the vasectomy', rest: 5, words: /\bvasectomy\b(?=.*\b(?:today|yesterday|(?:\d|one|two|three|four|five|six|few) days? ago|this week|last week|on \w+day)\b)/, advice: 'No lifting, running, or cycling for about a week, because it can start to bleed or swell. Walking is fine from the next day. Then start lighter for a week. What the clinic said comes first. Strong pain, a lot of swelling, or fever needs a doctor.' },
  { words: /\b(?:mole|skin tag|wart|lump|cyst)\b[^.]{0,15}\b(?:removed|cut out|taken off|burned off|frozen)\b(?=.*\b(?:today|yesterday|(?:\w+) days? ago|this week|last week|on \w+day)\b)/, advice: 'Keep it covered and dry, and until it has closed, usually one to two weeks, leave out what stretches, rubs, or presses on it. Save that with report_limit, kind movement, with the area. The rest of the body can train. Red, hot, or pus needs a doctor.' },
  { words: /\bjet[- ]?lag\w*\b/, advice: 'For two or three days, pass energy low to get_today. Daylight, a walk, and eating at the new times help most.' },
];
const lasting = /\b(?:every (?:night|month|time|week)|always|chronic|constantly|allerg\w*|infect\w*|fever|swoll?en|swelling|reaction|faint\w*|pass(?:ed|ing) out|dizz\w*|chest|heart|breath\w*|severe|unbearable|terrible|heavy bleeding|often|keeps? (?:getting|having|coming)|panic|anxiety|depress\w*|burn(?:ed|t)? ?out|won't stop|doesn't stop|for (?:weeks|months|years)|clot\w*|surgery|operation|results?|doctors?|dentist said)\b/;
// One of those things from today or yesterday, with how many days of rest are left. Null for anything that lasts or that isn't clear.
export function passingIn(text) {
  const words = text.toLowerCase().replace(/’/g, "'");
  const found = passing.find(entry => entry.words.test(words));
  const at = found && words.match(found.words).index;
  if (!found || lasting.test(words) || aboutOthers.test(words) || denied.test(words.slice(0, at)) || warningIn(text) || readCondition(text) || !['everyday condition', null].includes(readCondition(text, true))) return null;
  const past = /\byesterday\b|\blast night\b/.test(words) ? 1 : /\b(?:last (?:week|month|year)|(?:days?|weeks?|months?|years?) ago)\b/.test(words) ? 9 : 0;
  const later = /\b(?:tomorrow|next (?:week|month)|will|going to|planning|appointment|on (?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/.test(words);
  return { ...found, rest: later ? 0 : Math.max(0, (found.rest ?? 0) - past), advice: (later ? 'It hasn’t happened yet, so plan the hard session before it. After it: ' : '') + found.advice };
}
// Small things that hurt or feel odd for a few days. Pausing all training for them helps nobody.
const bumps = [
  { words: /\b(?:stub|bang|bump|knock)\w*\b[^.]{0,20}\btoes?\b|\btoes?\b[^.]{0,20}\bstubbed\b/, advice: 'Everything that doesn’t press on the toe is fine: upper body, seated machines, a bike if it doesn’t hurt. If it’s crooked, very swollen, or still hurts to walk on after two or three days, have it checked for a break.' },
  { words: /\bbruis\w*\b|\bblack and blue\b/, advice: 'Training is fine. Leave out what presses on it, such as a bar on a bruised shin or hip. Big bruises that come without a reason are one for a doctor.' },
  { words: /\bpaper ?cut\b|\bsplinter\b|\b(?:cut|nicked|sliced|scraped|grazed|scratched|burnt|burned|burn on|cut on|scrape on)\b[^.]{0,25}\b(?:fingers?|thumb|hand|palm|toe|foot|knees?|elbow|shin|arm|leg|skin)\b/, advice: 'Clean it, cover it, and train. For a hand, machines, straps, or a glove keep the grip off it for a few days. If it won’t stop bleeding, gapes, or turns red and hot, a doctor should look.' },
  { ache: true, words: /\bstiff neck\b|\bneck\b[^.]{0,15}\b(?:stiff|tight)\b|\btight neck\b|\bcrick in (?:my|the) neck\b/, advice: 'Usually gone in a few days. Keep moving it gently, keep it warm, and leave out overhead presses, shrugs, and a bar on the back until it turns freely. The rest is fine. If it follows a fall or a crash, or comes with numb arms, fever, or a bad headache, they need a doctor.' },
  { ache: true, words: /\b(?:tight|stiff)\b[^.]{0,15}\b(?:back|hips?|hip flexors?|hamstrings?|calf|calves|quads?|glutes?|shoulders?|ankles?)\b|\b(?:back|hips?|hip flexors?|hamstrings?|calf|calves|quads?|glutes?|shoulders?|ankles?)\b[^.]{0,20}\b(?:tight|stiff)\b/, advice: 'Tight isn’t injured. Moving helps more than resting: warm up longer, start the first exercise lighter, and leave out only what makes it worse today. If it turns into real pain, or it’s in the back and pulls down a leg, report it again.' },
  { painless: true, words: /\b(?:click(?:s|ing|y)?|crack(?:s|ing|ly|ed)?|pop(?:s|ping)|crunch(?:es|ing|y)|creak\w*|grinding|snapping)\b[^.]{0,30}\b(?:knees?|shoulders?|hips?|elbows?|ankles?|wrists?|neck|back|joints?|knuckles|fingers|toes)\b|\b(?:knees?|shoulders?|hips?|elbows?|ankles?|wrists?|neck|back|joints?|knuckles|fingers|toes)\b[^.]{0,20}\b(?:click(?:s|ing|y)?|crack(?:s|ing|ly)?|pop(?:s|ping)?|crunch(?:es|ing|y)|creak\w*|grinds?|grinding|snap(?:s|ping))\b/, advice: 'Joints that click without pain or swelling are normal and nothing to train around. If it starts to hurt, swell, lock, or give way, report it again.' },
];
const alarm = /\b(?:can't|cannot|can not|couldn't|could not|unable|limp\w*|numb\w*|tingl\w*|shoot\w*|radiat\w*|down my (?:leg|arm)s?|severe\w*|sharp|unbearable|terrible|excruciating|swoll?en|swelling|infect\w*|pus|fever|headaches?|deep|stitches|bones?|brok\w*|fractur\w*|sprain\w*|strain\w*|torn|tore|pulled|dislocat\w*|accident|crash\w*|fell|fall|hit my head|head|ribs?|eyes?|weeks|months|years|worse|always|chronic|lock(?:s|ed|ing)|gives? way|gave way|surgery|operation|blood thinners?)\b/;
const hurting = /\b(?:pain\w*|hurt\w*|ach(?:e|es|ing|y)|sore)\b/;
const painFree = /\b(?:no|without(?: any)?|zero) (?:\w+ )?pain\b|\b(?:doesn't|does not|don't|didn't|isn't|not) (?:really |actually |even )?(?:hurt\w*|pain\w*|ache|sore)\b|\bpain-?(?:less|free)\b/g;
export function bumpIn(text) {
  const words = text.toLowerCase().replace(/’/g, "'");
  const found = bumps.find(entry => entry.words.test(words));
  if (!found || alarm.test(words) || aboutOthers.test(words) || denied.test(words.slice(0, words.match(found.words).index)) || warningIn(text) || readCondition(text)) return null;
  const hurts = hurting.test(words.replace(painFree, ''));
  return hurts && (found.ache || found.painless) ? null : found.advice;
}

// Meningitis starts like a stiff neck with the flu.
export const isUrgentNeck = text => /\bstiff neck\b|\bneck (?:\w+ ){0,2}stiff\b/i.test(text) && /\b(?:fever\w*|high temperature|(?:bad|terrible|worst|severe|awful) headache|light hurts|confus\w*|rash)\b/i.test(text) && !aboutOthers.test(text.toLowerCase());

// Broken, out of the joint, or torn through. Whatever it was reported as, a doctor comes before the next session.
const part = '(?:bones?|arm|forearm|wrist|hand|finger|thumb|knuckle|leg|shin|ankle|foot|heel|toe|ribs?|collar ?bone|clavicle|shoulder|elbow|hip|pelvis|vertebrae?|spine|back|neck|nose|jaw|knee ?cap|patella|femur|tibia|fibula|scaphoid|metatarsal|tail ?bone|sternum|skull)';
const tissue = '(?:[apm]cl|lcl|ligaments?|tendons?|achilles|pec\\w*|bi?ceps|triceps|hamstrings?|quad\\w*|calf|muscles?)';
// “Broken sleep and back ache” isn't a broken back, so only small words may stand between.
const between = '(?: (?:my|the|an?|one|two|three|both|some|a few|left|right|lower|upper|outer|inner|big|little|small|ring|index|middle|pinky|first|second|third|fourth|fifth|of|in|something|bones?|a couple))*';
// Backs, necks, and knuckles crack without anything being broken.
const hard = '(?:bones?|ribs?|collar ?bone|clavicle|vertebrae?|skull|sternum|tail ?bone|nose|jaw|knee ?cap|patella|pelvis|shin|elbow|femur|tibia|fibula|heel bone)';
const serious = new RegExp([
  `\\b(?:broke|broken|fractured?|dislocat\\w*|subluxat\\w*)${between} ${part}\\b`, `\\bcracked${between} ${hard}\\b`, '\\b(?:fell|fall|crash\\w*|accident)\\b.*\\bcracked my (?:back|neck|spine|hip)\\b',
  `\\b${part}\\b[^.]{0,20}\\b(?:is|was|got|are)\\b[^.]{0,12}\\b(?:broken|fractured|cracked|dislocated|out of (?:the |its )?(?:joint|socket))\\b`,
  `\\b${part}\\b[^.]{0,12}\\b(?:popped|came|slipped|went) out\\b`,
  `\\b(?:stress|hairline) fractures?\\b`, `\\b${part} (?:stress )?fractures?\\b`,
  `\\b(?:torn?|tore|ruptured?|snapped)\\b[^.]{0,20}\\b${tissue}\\b`, `\\b${tissue}\\b[^.]{0,20}\\b(?:tears?|torn|ruptur\\w*|snapped)\\b`,
].join('|'));
// Nobody wears one without a reason.
const wearing = /\b(?:in|have|got|wear(?:ing)?|with|need) (?:a |an |my |this )?(?:(?:plaster|arm|leg|wrist|hard|new|big|full|ankle|finger|knee) )*(?:cast|splint|sling|plaster|air ?cast|walking boot|moon ?boot|neck brace|halo)\b(?! (?:iron|off))|\b(?:cast|splint|plaster|sling|boot) (?:is )?on (?:my|the) (?:left |right |broken )?(?:arm|forearm|wrist|hand|finger|thumb|leg|shin|ankle|foot|knee|toe)\b|\b(?:on|use|using|need|with|walk\w* on) (?:\w+ )?crutches\b/;
const wearingElsewhere = /\b(?:gips|eingegipst|krücken|gehstützen|orthese|yeso|enyesad[oa]|escayola\w*|muletas|férula|béquilles|attelle|plâtre|dans le plâtre|gesso|ingessat[oa]|stampelle|tala|engessad[oa]|krukken|spalk|gipsie|kulach|baisakhi)\b|béquilles|plâtre|krücken|प्लास्टर|बैसाखी|\b(?:haath|pair|hath|paon) (?:mein|me|par|pe) plaster\b/;
// A splint only at night, such as for carpal tunnel, doesn't stop anyone from training.
const atNight = /\b(?:at|every|during the|through the|over) nights?\b|\bnight(?:ly)? (?:splint|brace)\b|\b(?:when|while) (?:i )?(?:sleep\w*|asleep)\b|\b(?:to|in) bed\b/;
export const inCast = text => { const words = text.toLowerCase().replace(/’/g, "'"); if (atNight.test(words)) return false; const found = words.match(wearing) ?? words.match(wearingElsewhere); return Boolean(found) && !denied.test(words.slice(0, found.index)) && !aboutOthers.test(words) && !longAgo.test(words) && !/\b(?:seit|ist|war) .{0,15}\b(?:ab|weg)\b|\b(?:sin|ya no|plus de|senza|kein\w*|geen|bez) /.test(words) && !/\b(?:cast|splint|boot|sling|crutches|plaster) (?:came |is |was |now )?off\b|\b(?:off|out of|no longer|last year|months? ago)\b/.test(words); };
export function isSeriousInjury(text) {
  if (inCast(text) && !readCondition(text)) return true;
  const words = text.toLowerCase().replace(/’/g, "'");
  const found = words.match(serious);
  return Boolean(found) && !denied.test(words.slice(0, found.index)) && !aboutOthers.test(words) && !longAgo.test(words) && !/\b(?:healed|recovered|no longer|fine now|years ago|last year|old (?:injury|fracture|break|tear))\b/.test(words) && !readCondition(text);
}

const illness = /\b(?:flu|influenza|fever(?:ish)?|high temperature|stomach (?:bug|flu)|vomit\w*|throwing up|food poisoning|gastro\w*|norovirus|chest infection|bronchitis|pneumonia|covid(?:-19)?|corona(?:virus)?|tonsillitis|strep throat|(?:sinus|ear|throat|kidney|urinary) infection|mono(?:nucleosis)?|glandular fever)\b/;
// A few days ill, a mere cold, or null for anything that lasts.
export function illnessIn(text) {
  const words = text.toLowerCase().replace(/’/g, "'");
  const found = words.match(illness) ?? words.match(/\b(?:a|the|bad|head) cold\b|\brunny nose\b/);
  if (!found || denied.test(words.slice(0, found.index)) || aboutOthers.test(words) || longAgo.test(words) || /\blast (?:week|month|year)\b|\bweeks? ago\b|\b(?:better|over|recovered|fine) (?:now|it|from)\b|\b(?:hay ?fever|chronic|long[- ](?:covid|haul)|(?:since|after|post)[- ](?:my |having )?(?:covid|flu|corona)|myocarditis)\b/.test(words) || readCondition(text)) return null;
  return illness.test(words) ? /pneumonia|mono|glandular/.test(words) ? 'long' : 'days' : 'cold';
}

export const conditionOf = ({ kind, condition, text }) => (['health', 'condition'].includes(kind) ? condition ?? readCondition(text) ?? (kind === 'condition' ? readCondition(text, true) ?? 'other' : null) : null);
// A doctor's OK to train normally ends the held weights, but not the advice.
export const canBeCleared = limit => { const name = conditionOf(limit); return Boolean(name) && !conditions[name].stop && (isCareful(limit) || conditions[name].until) && !limit.cleared && (limit.kind === 'condition' || ['pregnancy', 'after birth', 'pregnancy loss', 'fertility treatment'].includes(name)); };
// For some, what they need to hear can't wait until the next session.
export const adviceFirst = limits => { const warned = limits.find(limit => conditionOf(limit) === 'warning sign'); if (warned) return warningIn(warned.text)?.advice ?? tips.warning; const said = limits.map(conditionOf).find(name => ['detached retina', 'aneurysm', 'numbness or weakness', 'pregnancy loss', 'fertility treatment'].includes(name)); return said ? tips[conditions[said].tip] : null; };
// Less food is the wrong answer to these.
export const holdsFood = name => Boolean(conditions[name]?.food);
export const stopsTraining = limit => Boolean(conditions[conditionOf(limit)]?.stop) && !limit.cleared;

const healed = limit => conditionOf(limit) === 'joint replacement' && /\byears? ago\b|\bin (?:19|20)\d\d\b/i.test(limit.text);
const isCareful = limit => {
  const name = conditionOf(limit);
  if (!name || (limit.cleared && !conditions[name].stop)) return false;
  // A joint that was replaced years ago has long healed.
  if (healed(limit)) return false;
  return name === 'other' ? toldToHold.test(limit.text.replace(/’/g, "'")) : !conditions[name].light;
};

// What the saved conditions mean for training.
export function trainingCare(limits) {
  const found = [...new Set(limits.map(conditionOf).filter(Boolean))];
  const careful = limits.some(isCareful);
  const own = [...limits.filter(limit => conditionOf(limit) === 'everyday condition').flatMap(({ text }) => everyday.filter(([pattern]) => pattern.test(text)).map(([, tip]) => tip)),
    ...limits.filter(limit => conditionOf(limit) === 'warning sign').flatMap(({ text }) => warningIn(text)?.advice ?? [])];
  // What a condition rules out. Some of it only until a doctor or physio has said it's fine.
  const not = limits.flatMap(limit => { const known = conditions[conditionOf(limit)]; return known?.not && !(known.until && (limit.cleared || healed(limit))) ? [known] : []; });
  // Until the check after birth, there's only gentle movement.
  const gentle = limits.some(limit => conditions[conditionOf(limit)]?.gentle && !limit.cleared);
  // With long Covid or ME, doing too much shows a day or two later, so sessions stay small.
  const pacing = limits.some(limit => conditions[conditionOf(limit)]?.pace && !limit.cleared);
  // Ones without a name of their own go by what the person said.
  const names = [...new Set(limits.flatMap(limit => { const name = conditionOf(limit); return !name ? [] : ['other', 'everyday condition', 'warning sign'].includes(name) ? ['“' + limit.text + '”'] : [name]; }))];
  return { conditions: found, names, careful, gentle, pacing, stopped: limits.filter(stopsTraining).map(conditionOf), not, tips: [...new Set([...found.map(name => tips[name === 'other' && limits.some(limit => conditionOf(limit) === 'other' && isCareful(limit)) ? 'held' : conditions[name].tip]), ...own])] };
}

const onBack = /\b(?:bench press|floor press|glute bridges?|hip thrusts?|dead bugs?|sit[- ]?ups?|crunch(?:es)?|skull ?crushers?|pull[- ]?overs?|leg raises?|lying|(?:chest|dumbbell|db) fl(?:y|ye|yes|ies))\b/i;
const upright = /\b(?:incline|seated|standing|machine|cable|side-lying|hanging)\b/i;
// Why an exercise doesn't suit a condition, or null when it's fine.
const unsuited = ({ conditions: found, not }, name) => (found.includes('pregnancy') && onBack.test(name) && (!upright.test(name) || /\bcrunch/i.test(name)) ? 'not flat on the back during pregnancy'
  : not.find(known => known.not.test(name) && !known.unless?.test(name))?.why ?? null);

// What a body can't do for good, which is different from an injury that heals.
const bodies = {
  legs: { not: /\b(?:squats?|lunges?|leg|legs|hamstrings?|quads?|calf|calves|glutes?|hip|step[- ]?ups?|dead ?lifts?|rdls?|romanian|good mornings?|swings?|cleans?|snatch(?:es)?|thrusters?|burpees?|jump\w*|running|run|jog\w*|walk\w*|cycling|bik\w*|elliptical|rower|rowing machine|planks?|push[- ]?ups?|mountain climbers?|bird dogs?|dead bugs?|side-lying|standing|bent[- ]over|barbell rows?|wall sits?|step\w*|stairs?)\b/i, unless: /\b(?:hand|arm|wheelchair|chair)\b/i, why: 'needs their legs' },
  'one leg': { not: /\b(?:squats?|dead ?lifts?|rdls?|romanian|lunges?|step[- ]?ups?|burpees?|jump\w*|running|run|jog\w*|swings?|cleans?|snatch(?:es)?|thrusters?|bird dogs?)\b/i, unless: /\b(?:one|single)[- ]leg(?:ged)?\b/i, why: 'needs both legs' },
  'one arm': { not: /\b(?:barbell|bench|press|rows?|pull[- ]?ups?|chin[- ]?ups?|pull[- ]?downs?|push[- ]?ups?|push[- ]?downs?|dips?|planks?|fly|flyes?|flies|pull[- ]?overs?|cleans?|snatch(?:es)?|burpees?)\b/i, unless: /\b(?:one|single)[- ]arm(?:ed)?\b|\bleg press\b|\bcalf\b/i, why: 'needs both arms' },
  standing: { not: /\b(?:squats?|lunges?|step[- ]?ups?|dead ?lifts?|rdls?|romanian|good mornings?|swings?|cleans?|snatch(?:es)?|thrusters?|burpees?|jump\w*|running|run|jog\w*|walk\w*|standing|bent[- ]over|barbell rows?)\b/i, why: 'needs standing up' },
};
export const bodyTypes = Object.keys(bodies);
const inWheelchair = /\b(?:i'm|i am|i've been|i use|i'm using) (?:always |permanently )?(?:in )?a (?:manual |power |electric )?wheelchair\b|\b(?:i'm|i am) (?:a )?(?:paraplegic|wheelchair user)\b|\bmy legs (?:do not|don't|no longer) work\b|\bparaly[sz]ed (?:from the waist|legs)\b/;
// A broken leg heals. These are for good.
const forNow = /\b(?:until|for (?:a|the next|\w+) (?:few )?(?:days?|weeks?|months?)|broken|broke|fractur\w*|cast|crutches|sprain\w*|temporar\w*|surgery)\b/;
const lost = part => new RegExp('\\b(?:lost|missing|without) (?:my |a |an |one |the )?(?:left |right |lower )?' + part + '\\b(?! (?:day|strength|power|muscle|size|weight|grip|speed))|\\b(?:only |just )?(?:have |got |with )(?:only |just )?one (?:good |working )?' + part + '\\b(?! (?:is |that is |that\'s )?(?:a (?:bit|little) )?(?:shorter|longer|weaker|stronger|smaller|bigger|thinner|free|day|workout|session))|\\b(?:prosthetic|artificial|amputated|paraly[sz]ed) (?:left |right |lower )?' + part + '\\b|\\b(?:left |right )?' + part + ' (?:is |was |has been |got )?(?:amputated|missing|paraly[sz]ed)\\b|\\bone[- ](?:' + part + 'ged|' + part + 'ed)\\b');
const lostParts = { 'one leg': [lost('leg'), lost('foot'), /\b(?:below|above)[- ](?:the[- ])?knee amput\w*\b|\bleg amput\w*\b|\bamput\w* (?:of |at |below |above )?(?:the |my )?(?:left |right )?(?:leg|knee|foot)\b/], 'one arm': [lost('arm'), lost('hand'), /\b(?:arm|hand) amput\w*\b|\bamput\w* (?:of |at |below |above )?(?:the |my )?(?:left |right )?(?:arm|elbow|hand)\b/] };
// What someone said about their body, as something they can't use for good. Null when it heals, or is about someone else.
export function bodyIn(words) {
  const text = words.toLowerCase().replace(/’/g, "'");
  // “As a kid” is about them, and “my kid” isn’t.
  if (forNow.test(text) || aboutOthers.test(text.replace(/\b(?:as|when i was) an? (?:\w+ )?(?:kid|child|baby|boy|girl|teenager)\b/g, ''))) return null;
  if (inWheelchair.test(text) || /\b(?:paraplegi\w*|(?:tetra|quadri)plegi\w*|wheelchair[- ](?:user|bound))\b|\b(?:both|no) legs\b[^.]*\bamput\w*|\bamput\w*[^.]*\bboth legs\b|\b(?:double|bilateral) (?:leg )?amput\w*\b/.test(text)) return 'legs';
  return Object.keys(lostParts).find(part => lostParts[part].some(pattern => { const found = text.match(pattern); return found && !denied.test(text.slice(0, found.index)); })) ?? null;
}
export const bodyOf = ({ details, facts, limits = [] }) => [...new Set(details.cannotUse ?? [...facts.map(fact => (bodyIn(fact) === 'legs' ? 'legs' : null)), ...limits.filter(({ kind }) => ['health', 'condition'].includes(kind)).map(({ text }) => bodyIn(text))].filter(Boolean))];

// Why an exercise isn't for this person, or null when it's fine.
// Neck exercises are for healthy adults. With nearly any condition, or a neck that was ever trouble, they aren't worth it.
const neckMoves = /\bneck (?:curls?|extensions?|raises?|harness)\b/i;
const fineForNecks = ['trying for a baby', 'everyday condition', 'anaemia', 'diabetes', 'asthma', 'weight-loss medicine'];
function neckRisk({ details, limits }) {
  return details.age < 18 || details.age >= 60 || limits.some(limit => /\b(?:neck|whiplash|head|concuss\w*)\b/i.test(limit.text) || (conditionOf(limit) && !fineForNecks.includes(conditionOf(limit))));
}
export function unfit(state, name) {
  if (neckMoves.test(name) && neckRisk(state)) return 'loading the neck isn’t worth the risk for them';
  const body = bodyOf(state).map(part => bodies[part]).find(({ not, unless }) => not.test(name) && !unless?.test(name));
  return unsuited(trainingCare(state.limits), name) ?? overCap(state.limits, name) ?? body?.why ?? null;
}

// Upper-body and single-side work to fill the places that opened up.
export const fillers = {
  legs: ['Machine chest press', 'Seated cable row', 'Seated dumbbell shoulder press', 'Lat pulldown', 'Dumbbell lateral raise', 'Dumbbell curl', 'Cable triceps pushdown', 'Band row', 'Band chest press', 'Band shoulder press', 'Band pull-apart', 'Band curl', 'Seated chair press-ups', 'Seated side bends', 'Seated arm circles'],
  'one arm': ['One-arm dumbbell row', 'One-arm dumbbell floor press', 'One-arm dumbbell shoulder press', 'One-arm lat pulldown', 'Leg press', 'Goblet squat', 'Bodyweight squat', 'Glute bridge', 'Reverse lunge', 'Dead bug'],
  'one leg': ['Leg press', 'Leg extension', 'Machine chest press', 'Seated cable row', 'Seated dumbbell shoulder press', 'Single-leg glute bridge', 'Dumbbell curl', 'Push-ups', 'Band row'],
  standing: ['Leg press', 'Leg extension', 'Seated leg curl', 'Machine chest press', 'Seated cable row', 'Seated dumbbell shoulder press', 'Glute bridge', 'Seated calf raise', 'Dumbbell curl', 'Push-ups', 'Band row'],
};

// Gentle movement for the first weeks after birth, from NHS advice.
export const gentleMoves = /\b(?:walk\w*|stroll\w*|pelvic|kegels?|breath\w*|stretch\w*|heel slides?|cat[- ]cow)\b/i;
export const gentleStart = {
  title: 'Gentle start', minutes: 20,
  exercises: [
    { exercise: 'Walking', minutes: 10, why: 'An easy pace. Add a few minutes when it feels good.' },
    { exercise: 'Pelvic floor squeezes', sets: 3, reps: '8–10', why: 'Squeeze and lift for a few seconds, then let go fully. Lying, sitting, or standing.' },
    { exercise: 'Pelvic tilts', sets: 2, reps: '8–10', why: 'Lying with bent knees, or standing against a wall. Slow and comfortable.' },
    { exercise: 'Deep belly breathing', sets: 2, reps: '5–8', why: 'Breathe out slowly and gently draw the lower belly in.' },
  ],
  why: 'Until a midwife or doctor has checked them, usually about six weeks after birth, only gentle movement. After a C-section or a hard birth it can take longer. Ask how they feel first.',
};
