// One real Gemini generation request; no D1, Vectorize or KV writes.
const key = process.env.GEMINI_API_KEY?.trim();
if (!key) throw new Error('Set GEMINI_API_KEY in the current shell. Do not commit it.');
const model = process.argv[2] || 'gemini-3.5-flash';
const level = (process.argv[3] || 'low').toUpperCase();
if (!/^[a-zA-Z0-9._-]+$/.test(model)) throw new Error('Invalid model name');
if (!['MINIMAL','LOW','MEDIUM','HIGH','NONE'].includes(level)) throw new Error('Invalid thinking level');
const safe = value => String(value ?? '').split(key).join('[REDACTED]').slice(0,1000);
try {
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: {'content-type':'application/json','x-goog-api-key': key},
    signal: AbortSignal.timeout(65000),
    body: JSON.stringify({
      systemInstruction: {parts:[{text:'Return a JSON object with answer (string) and usedSourceIds (array of numbers).'}]},
      contents: [{role:'user',parts:[{text:'Return answer OK and an empty usedSourceIds array.'}]}],
      generationConfig: {maxOutputTokens:8192,responseMimeType:'application/json',...(level==='NONE'?{}:{thinkingConfig:{thinkingLevel:level}})}
    })
  });
  console.log('Model:',model,'Thinking:',level,'HTTP:',response.status);
  const data = await response.json();
  if (!response.ok) {
    console.log('Provider status:',safe(data.error?.status));
    console.log('Provider message:',safe(data.error?.message));
    for(const detail of data.error?.details ?? []) if(detail?.reason) console.log('Reason:',safe(detail.reason));
    process.exitCode=1;
  } else {
    const c=data.candidates?.[0];
    console.log('Finish reason:',safe(c?.finishReason));
    const raw=c?.content?.parts?.filter(p=>!p.thought).map(p=>p.text??'').join('')??'';
    let valid=false;
    try {const a=JSON.parse(raw.replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''));valid=typeof a.answer==='string'&&a.answer.trim().length>0&&Array.isArray(a.usedSourceIds)&&a.usedSourceIds.length===0;}catch{}
    console.log('JSON answer valid:',valid);
    if(c?.finishReason!=='STOP'||!valid)process.exitCode=1;
  }
}catch(error){console.log('Request error:',safe(error?.name));process.exitCode=1;}
