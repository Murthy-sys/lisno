import { useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { PMRequestsPanel } from "./PMRequestsPanel";
import { PMOperationsPanel } from "./PMOperationsPanel";
import "./project-manager.css";
export function PMCounterpartPanel({projectId,icon}:{projectId:string;icon?:ReactNode}){const auth=useAuth();const [params]=useSearchParams();const [open,setOpen]=useState(params.has("pm"));if(!projectId||!hasFrontendPermission(auth.authorization,"pm.workspace.read")||auth.user?.role==="site_manager"||auth.user?.role==="super_admin")return null;const role=auth.user?.role;return <details className="ui-expansion-panel pm-workspace pm-counterpart" open={open} onToggle={e=>setOpen(e.currentTarget.open)}><summary className="ui-expansion-trigger">{icon ? <span className="procurement-section-icon">{icon}</span> : null}Project coordination</summary>{open?<>{role==="procurement"?<PMRequestsPanel projectId={projectId} tab="procurement"/>:null}{role==="designer"?<PMRequestsPanel projectId={projectId} tab="supply"/>:null}{["procurement","designer","finance_head","vendor"].includes(role??"")?<PMOperationsPanel projectId={projectId} tab="vendors"/>:null}{role==="client"?<PMOperationsPanel projectId={projectId} tab="client"/>:null}</>:null}</details>;}
