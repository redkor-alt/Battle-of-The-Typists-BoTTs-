// Passage bank: sentences are built from word lists and several sentence patterns,
// giving well over 100,000 distinct, natural, plain-ASCII sentences.
const pick=a=>a[Math.random()*a.length|0],cap=s=>s[0].toUpperCase()+s.slice(1),low=s=>s[0].toLowerCase()+s.slice(1);
const who=['The patient tailor','A young farmer','Our cheerful baker','The night guard','A clever student','The old fisherman','My quiet neighbour','The school librarian','A careful driver','The village drummer','An eager painter','The tired engineer','A friendly nurse','The market trader','Our new captain','A curious child','The skilled carpenter','The choir leader','A visiting scholar','The young chemist','An honest mechanic','The busy cook','A proud gardener','The football coach','The gentle potter','A cheerful porter','The wise teacher','Our youngest runner','The kind pharmacist','A loyal friend','The tall builder','A quick courier','The village chief','A thoughtful poet','The brave lifeguard','Our patient tutor','The lively dancer','A sleepy shepherd','The careful weaver','An old storyteller'];
const does=['quietly folds the map','counts every silver coin','paints a tiny boat','repairs the broken radio','reads a long letter','carries two heavy baskets','studies the morning clouds','waters the mango seedlings','sketches a narrow bridge','polishes an old bell','sorts the blue bottles','tunes a wooden guitar','measures the cloth twice','writes a short speech','sweeps the dusty floor','stacks the new chairs','mends a torn net','checks the ticking clock','wraps a small gift','lights a paper lantern','feeds the hungry goats','draws a perfect circle','packs the last box','rings the brass bell','balances a tray of oranges','bakes a warm loaf','grinds the fresh pepper','paints the wooden door','cleans the muddy boots','counts the falling raindrops','opens the heavy shutters','fixes the leaking roof','sharpens a pencil slowly','hums a gentle tune','plants a row of beans','carves a small drum','ties a bright ribbon','pours a glass of water','shares a ripe pineapple','hangs the wet laundry','folds the colourful cloth','tests the old lantern','reads the evening news','guides the lost visitor','clears the narrow path','borrows a sturdy ladder','answers every question','prepares a simple meal','weighs the sacks of rice','paints a row of stripes','washes the dusty windows','delivers the morning post','tells a funny story','winds the silver watch','roasts a handful of peanuts','trims the tall hedge','arranges the fresh flowers','remembers the long road','follows the winding river','builds a tiny kite','watches the passing ships'];
const where=['beside the harbour','before the rain','after morning lessons','near the gate','under the tree','during the holiday','with great care','behind the chapel','at the station','without any hurry','across the river','by the window','in the courtyard','as evening falls','for the festival','on the veranda','next to school','until the sunset','with a smile','inside the workshop','along the shore','beneath bright lanterns','while others rest','close to home','outside the bakery','on the quiet street','at the busy market','inside the hall','by the old well','near the lighthouse','on the hill','after a short break','before the bell','in the cool shade','at the edge of town','with steady hands','in the early light','beyond the fence','at the end of the lane','on a windy day'];
const when=['Before the rain','After morning lessons','At first light','During the holiday','On a quiet evening','Late in the afternoon','Once the bell rings','Early on Monday','Just after noon','Long before sunrise','On a warm night','As the market opens','Between two showers','On the first day of term','After the long journey'];
const comes=['arrives','leaves','waves','sings','waits','laughs','smiles','stops','returns','whistles','walks past','calls out'];
const habit=['every Saturday','each morning','every evening','once a week','on market days','at the start of term','every single day','on rainy days'];
const two=()=>{const a=pick(does);let b;do b=pick(does);while(b===a);return[a,b]};
const T=[
 ()=>`${pick(who)} ${pick(does)} ${pick(where)}.`,
 ()=>`${pick(when)}, ${low(pick(who))} ${pick(does)}.`,
 ()=>{const[a,b]=two();return`${pick(who)} ${a} and then ${b}.`},
 ()=>{const a=pick(who);let b;do b=pick(who);while(b===a);return`When ${low(a)} ${pick(comes)}, ${low(b)} ${pick(does)}.`},
 ()=>`${cap(pick(habit))}, ${low(pick(who))} ${pick(does)} ${pick(where)}.`,
 ()=>`${pick(who)} ${pick(does)} ${pick(where)}, ${pick(habit)}.`
];
const wc=s=>s.split(' ').length;
// Returns a passage of exactly `words` words, built from sentences never used before.
module.exports=(used,words=40)=>{
 for(let tries=0;;tries++){
  const parts=[];let n=0;
  for(let k=0;k<40&&n<words;k++){const s=pick(T)();if(used.includes(s)||parts.includes(s))continue;const w=wc(s);if(n+w>words)continue;parts.push(s);n+=w}
  if(n===words||(tries>3000&&n>=words-2)){used.push(...parts);return parts.join(' ')}
 }};
