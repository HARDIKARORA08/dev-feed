// The feed is English only. Titles are short, so this looks for clear signs of another language
// and lets anything doubtful through.
const OTHER = new Set('el los las una para con por como que del está más sobre desde cómo qué uma não você são com dos das mais seu sua os ao pelo le les des une est dans pour avec sur et du comment vous votre der die das und ist nicht mit für ein eine von wie auf den dem im il di che per una sono della gli nel het een van voor niet bir ve için ile nasıl и в на не что jak nie się na do dla cara dan yang untuk dengan của và'.split(' '));
const ENGLISH = new Set('the a an of to in and for is with how on your why what from it you we are that this by at as be can not'.split(' '));
export function isEnglish(title, summary = '') {
  const text = `${title} ${summary.slice(0, 300)}`;
  const letters = text.match(/\p{L}/gu) || [];
  const foreign = letters.filter((c) => !/\p{Script=Latin}/u.test(c)).length;
  if (letters.length && foreign / letters.length > 0.15) return false;
  const words = text.toLowerCase().match(/\p{L}+/gu) || [];
  let o = 0, e = 0;
  for (const w of words) { if (ENGLISH.has(w)) e++; else if (OTHER.has(w)) o++; }
  return !(o >= 2 && o > e);
}
