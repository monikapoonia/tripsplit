import assert from 'node:assert'
import {split,eligible,balances,settle} from './logic.js'
const s=split(10001,['a','b','c']);assert.equal(Object.values(s).reduce((x,y)=>x+y),10001)
const M=(id,j,l)=>({id,joined_at:j,left_at:l})
assert(!eligible(M('n','2026-12-04T00:00:00Z'),'2026-12-02'));assert(eligible(M('n','2026-12-04T00:00:00Z'),'2026-12-04'))
assert(!eligible(M('k','2026-12-01T00:00:00Z','2026-12-03T00:00:00Z'),'2026-12-04'))
// sample scenario: Aman,Riya,Karan; Neha joins day 4
const ms=['A','R','K','N'].map(id=>M(id,'2026-12-01T00:00:00Z'));ms[3].joined_at='2026-12-04T00:00:00Z'
const E=(paid_by,amount,ids)=>({paid_by,amount,shares:split(amount,ids)})
const es=[E('A',900000,['A','R','K']),E('R',240000,['A','R','K']),E('K',120000,['A','R','K','N'])]
const b=balances(ms,es);assert.equal(Object.values(b).reduce((x,y)=>x+y),0)
const p=settle(b);console.log(b,p);assert(p.length<=3)
// circular debts A->B->C->A cancel out
assert.equal(settle(balances([{id:'a'},{id:'b'},{id:'c'}],[E('a',100,['b']),E('b',100,['c']),E('c',100,['a'])])).length,0)
console.log('all tests passed')
