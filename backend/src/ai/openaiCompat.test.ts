import assert from 'node:assert/strict';
import {test} from 'node:test';
import {providerReasoningControls,providerPriceControls,assertProviderControls,requireNonEmptyModelText,cleanReply} from './openaiCompat.js';
import {validateZurelayRequest} from './zurelayWire.js';
const id='deepseek_v4_1_flash_1017';
test('nonempty text is preserved and empty text remains an explicit failure without fallback permission',()=>{
 assert.equal(requireNonEmptyModelText('  answer  ',id),'answer');assert.throws(()=>requireNonEmptyModelText('   ',id),{code:'EMPTY_PROVIDER_RESPONSE'});
});
test('an unseen character before a reply is taken off, and the ones inside it stay',()=>{
 for(const start of ['\u200b','\ufeff\u200b ','\n\u2060'])assert.equal(cleanReply(`${start}[[more:apps]] `),'[[more:apps]]');
 assert.equal(cleanReply('a\u200bb'),'a\u200bb');
 assert.throws(()=>requireNonEmptyModelText('\u200b',id),{code:'EMPTY_PROVIDER_RESPONSE'});
});
test('compact DeepSeek output uses documented reasoning_effort none, without unsupported Sonnet controls',()=>{
 assert.deepEqual(providerReasoningControls('zurelay','none',id),{thinking:{type:'disabled'}});
 assert.deepEqual(providerReasoningControls('zurelay','default',id),{});
 assert.deepEqual(providerReasoningControls('zurelay','none','claude_sonnet_5_5'),{});
 assert.deepEqual(providerPriceControls(id,'zurelay'),{});
});
test('the serialized nonthinking control cannot be removed and hidden provider alternatives are refused',()=>{
 const expected={...providerReasoningControls('zurelay','none',id)};
 assert.doesNotThrow(()=>assertProviderControls(JSON.stringify(expected),id,'zurelay','none'));
 for(const changed of [{},{reasoning_effort:'none'},{reasoning_effort:'high'},{thinking:undefined}])assert.throws(()=>assertProviderControls(JSON.stringify(changed),id,'zurelay','none'),{code:'MODEL_DISPATCH_BINDING_DENIED'});
 const request={model:'deepseek-v4.1-flash-1214',max_tokens:64,messages:[{role:'user',content:'Fixture'}],...expected};
 for(const extra of [{provider:{max_price:{prompt:.03}}},{models:['claude-sonnet-5-5']},{routing:'auto'}])assert.throws(()=>validateZurelayRequest({...request,...extra},request.model),{code:'MODEL_DESTINATION_DENIED'});
});
