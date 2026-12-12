import process from "node:process";

export type AiTask = "search" | "copy" | "copilot";
type Provider = { endpoint:string; key:string; model:string; name:"lovable"|"gemini"|"openai" };
type Environment = Record<string,string|undefined>;

const defaults:Record<AiTask,string> = {
  search:"google/gemini-2.5-flash",
  copy:"google/gemini-3-flash-preview",
  copilot:"google/gemini-3-flash-preview",
};

/** Explicit server-only routing. Never send data or credentials to a fallback provider. */
export function resolveAiProvider(env:Environment,task:AiTask):Provider|null {
  const selected=env.GABLEY_AI_PROVIDER?.trim()||"disabled";
  if(selected==="disabled")return null;
  if(selected==="lovable"){
    const key=env.LOVABLE_API_KEY?.trim();
    return key?{name:"lovable",key,model:defaults[task],endpoint:"https://ai.gateway.lovable.dev/v1/chat/completions"}:null;
  }
  if(selected==="gemini"){
    const key=env.GABLEY_GEMINI_API_KEY?.trim();
    const model=env.GABLEY_GEMINI_MODEL?.trim();
    if(!key||!model||!/^gemini-[a-z0-9][a-z0-9.-]{0,90}$/i.test(model))return null;
    return {name:"gemini",key,model,endpoint:"https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"};
  }
  if(selected==="openai"){
    const key=env.GABLEY_OPENAI_API_KEY?.trim();
    const model=env.GABLEY_OPENAI_MODEL?.trim();
    if(!key||!model||!/^gpt-[a-z0-9][a-z0-9.-]{0,90}$/i.test(model))return null;
    return {name:"openai",key,model,endpoint:"https://api.openai.com/v1/chat/completions"};
  }
  return null;
}

export function configuredAiProvider(task:AiTask) {
  return resolveAiProvider(process.env,task);
}

type ChatRequest = {
  messages: { role:"system"|"user"|"assistant"; content:string }[];
  temperature?:number;
  tools?:unknown[];
  tool_choice?:unknown;
  response_format?:{ type:"json_object" };
};

/** Fixed endpoints; no redirects, cross-provider retries, client keys or raw error bodies. */
export async function requestAiCompletion(provider:Provider, task:AiTask, body:ChatRequest, transport:typeof fetch=fetch) {
  const {temperature,...other}=body;
  const payload=provider.name==="openai"?{...other,model:provider.model,store:false,max_completion_tokens:task==="search"?2048:4096}:{...body,model:provider.model,...(provider.name==="gemini"?{max_tokens:task==="search"?1024:4096}:{})};
  return transport(provider.endpoint,{
    method:"POST", redirect:"error",
    signal:AbortSignal.timeout(task==="search"?12_000:30_000),
    headers:{"Content-Type":"application/json",Authorization:"Bearer "+provider.key},
    body:JSON.stringify(payload),
  });
}
