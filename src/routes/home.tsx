import { createFileRoute, redirect } from "@tanstack/react-router";
// Canonical public homepage; retain old bookmarks without duplicate content.
export const Route=createFileRoute("/home")({beforeLoad:()=>{throw redirect({to:"/",statusCode:301,replace:true});}});
