import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import App from "./App";
import {
  capturePasswordResetTokenBeforeRouterMount
} from "./auth/passwordResetTokenVault";
import { captureVendorKpiTokenBeforeRouterMount } from "./features/procurement/vendorKpiTokenVault";
import { captureVendorInductionTokenBeforeRouterMount } from "./features/procurement/vendorInductionTokenVault";
import { captureVendorBoqTokenBeforeRouterMount } from "./features/procurement/vendorBoqTokenVault";
import "./styles/index.css";
import "./styles/brand.css";
import "./styles/role-themes.css";
import "./styles/access-administration.css";
import "./styles/invitations.css";
import "./styles/client-responses.css";
import "./styles/estimate-delivery.css";
import "./styles/designer-design-plans.css";
import "./styles/admin-home.css";
import "./styles/designer-home.css";

let shareToken: string | undefined;
if (window.location.pathname === "/shared-studies") {
  shareToken = /^#token=([A-Za-z0-9_-]{43})$/.exec(window.location.hash)?.[1] ?? "";
  window.history.replaceState(null, "", "/shared-studies");
}

capturePasswordResetTokenBeforeRouterMount();
captureVendorKpiTokenBeforeRouterMount();
captureVendorInductionTokenBeforeRouterMount();
captureVendorBoqTokenBeforeRouterMount();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App shareToken={shareToken} />
  </StrictMode>
);
