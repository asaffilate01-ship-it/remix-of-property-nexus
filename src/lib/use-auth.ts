import { useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export function useAuth() {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active=true;
    let revision=0;
    const apply=(value:Session|null)=>{
      if(!active)return;
      setSession(value);
      setUser(value?.user??null);
      setLoading(false);
    };
    const {data:sub}=supabase.auth.onAuthStateChange((_event,s)=>{
      revision++;
      apply(s);
    });
    const initialRevision=revision;
    void supabase.auth.getSession().then(({data,error})=>{
      if(active&&revision===initialRevision)apply(error?null:data.session);
    }).catch(()=>{
      if(active&&revision===initialRevision)apply(null);
    });
    return ()=>{active=false;sub.subscription.unsubscribe();};
  }, []);

  return { session, user, loading };
}
