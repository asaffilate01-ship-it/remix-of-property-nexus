import { createFileRoute, redirect } from "@tanstack/react-router";
// The shared preview password is retired. Ignore untrusted legacy next targets.
export const Route=createFileRoute("/unlock")({beforeLoad:()=>{throw redirect({to:"/",statusCode:302,replace:true});}});
