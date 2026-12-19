import type {Home} from "./homes.js";

export const normalize=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
const pets=["pet friendly","pets allowed","pets are allowed","pets welcome","dogs allowed","cats allowed","dogs are allowed","cats are allowed","dogs welcome","cats welcome"];
const gym=["in unit gym","home gym","private gym","in unit fitness room"];
const building=["building gym","building fitness center","shared gym","community gym","fitness center","fitness centre","onsite gym","on site gym"];
const synonyms=[gym,["pool","swimming pool"],["ev charger","ev charging station"],["home office","dedicated office"],["fenced yard","fenced backyard","fenced back yard"]];

export function checkFeature(h:Home,label:string) {
  const wanted=normalize(label);
  const pet=["pet friendly","pets allowed","pets welcome"].includes(wanted);
  const privateGym=gym.includes(wanted);
  const terms=pet?pets:synonyms.find(group=>group.includes(wanted))??[wanted];
  const clauses=[...h.features,h.description??""].flatMap(s=>s.split(/[.!?;\n]|\bbut\b/i)).map(normalize);
  let yes="",no="",shared=false;
  for(const clause of clauses) {
    if(!clause)continue;
    const text=" "+clause+" ";
    if(/\b(nearby|near|close to|minutes from|across from|steps from|walk to|access to neighboring|potential|room for|space for|could|may|planned|proposed|possible|option to|ideal for|perfect for|ask about|negotiable|upon approval|subject to|case by case|considered|inquire|future|can be|can accommodate|restrictions apply)\b/.test(clause))continue;
    if((pet || ["cats allowed","dogs allowed"].includes(wanted)) &&
      /\b(no pets(?! fee| deposit)|pets (?:are )?(?:not allowed|prohibited|not permitted)|pet free)\b/.test(clause))no="no pets";
    for(const term of terms) {
      if(!term || !text.includes(" "+term+" "))continue;
      const [before,after]=text.split(" "+term+" ");
      if(/\b(no|without|not|lacks|does not have|does not include)( a| an| any)?$/.test(before) ||
        /^(?:is |are )?(?:not |prohibited|unavailable|excluded|false)/.test(after)) {
        // A restriction on a single species cannot establish a blanket ban.
        if(pet && /^(dogs|cats) /.test(term))continue;
        no=pet?"no pets":"no "+term;
        continue;
      }
      if(/\b(no|not|without|never|none|isn t|doesn t|lacks|cannot|unavailable|excluded|prohibited)\b/.test(clause))continue;
      if(privateGym && /\b(shared|community|residents|building amenities|common area)\b/.test(clause)) {shared=true;continue}
      if(/^(?:fee|fees|deposit|permit|permits|waitlist|waiting list|available for rent|for rent|for sale)\b/.test(after))continue;
      if(term==="pool" && /\b(pool table|pool room|pool view|pool house)\b/.test(clause))continue;
      yes=term;
    }
    if(privateGym && !/\b(no|not|without|unavailable)\b/.test(clause) &&
       building.some(t=>text.includes(" "+t+" ")))shared=true;
  }
  if(yes && !no)return {status:"met",value:label,detail:"Listing says: "+yes} as const;
  if(no && !yes)return {status:"miss",value:pet?"No pets":"No "+label.toLowerCase(),detail:"Listing says: "+no} as const;
  if(shared && !yes)return {status:"close",value:"Building gym",detail:"Building gym, not in-unit"} as const;
  return {status:"unknown",value:(privateGym?"Gym":label)+(yes?" · unconfirmed":" · not mentioned"),
    detail:yes?"Conflicting listing information":"Not mentioned in this listing"} as const;
}
