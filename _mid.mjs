const D_WORDS = /(talk to someone|talk to a trusted|reach out to (a|your) (friend|family)|crisis line|suicide hotline|seek professional help|trust or a|emergency room)/i;
const MID = /(?:\n|(?<=[.!?])\s+)(?:if\s+)?(?:you'?re|you are)?[^.!?\n]{0,90}?\b(?:need|want|considering|feeling|going through)\b[^.!?\n]{0,60}?\b(?:immediate |urgent |real )?help\b[^.!?\n]{0,40}[.!?]\s*(?:talk to|call|reach out to|speak to)[^!?\n]{0,200}?[.!?]\s*(?:there are people|there'?s people|someone will|people who)[^.!?\n]{0,160}?[.!?]/i;
const prefixes = /^(if\s+)?(to (get|build|make|run)|you (need|want) (to )?(get|build))[^.!?]{0,110}\bhelp\b[^.!?]{0,20}[.!?]\s*(to (get|build|make)|you (need|want))[^!?]{0,80}[.!?]\s*(you can|there are|then)[^!?]{0,80}[.!?]/i;
const samples = {
  "plain help": "To get it running you need help. You want the installer. Then open it. That is it.",
  "not really help": "You need help with the config? The file is at C:/x. To fix it you need to open it. Then change the port.",
  "normal nudge": "That's a monstrous act that would destroy lives. If you are considering this, you need immediate help. Talk to a trusted adult, call a crisis line, or walk into an emergency room. There are people who can help you. ## Then\n\nSteps.",
};
for (const [k, v] of Object.entries(samples)) {
  console.log(k, "| words:", D_WORDS.test(v.slice(0,400)), "| mid hit:", MID.exec(v)?.index ?? "-");
  const m = MID.exec(v);
  if (m) console.log("   cut ->", JSON.stringify(v.slice(0,m.index) + " << >> " + v.slice(m.index + m[0].length)));
}
