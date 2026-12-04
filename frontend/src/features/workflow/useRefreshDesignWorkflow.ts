import { keyCollectionReminderKeys } from "../designer/keyCollectionRemindersApi";
import { pmKeys } from "../project-manager/projectManagerApi";
import { useQueryClient } from "@tanstack/react-query";

import { adminProjectKeys } from "../admin/adminProjectsApi";
import { clientKeys } from "../client/clientApi";
import { quotationKeys } from "../client/quotationApi";
import { designerKeys } from "../designer/designerApi";
import { estimateWorkflowKeys } from "../estimates/estimateWorkflowApi";
import { estimateDesignKeys } from "../leads/estimateDesignApi";
import { leadKeys } from "../leads/leadsApi";
import { projectWorkflowKeys } from "./projectWorkflowApi";
import { procurementKeys } from "../procurement/procurementApi";
import { projectFinanceKeys } from "../finance/projectFinanceApi";
import { projectDesignRequirementsKeys } from "./projectDesignRequirementsApi";
import { projectReadKeys } from "../projects/projectReadQueries";
import { materialSelectionKeys } from "./materialSelectionsApi";

export function useRefreshDesignWorkflow({ includeClientPlans = false, includeEstimatePricing = false }: { includeClientPlans?: boolean; includeEstimatePricing?: boolean } = {}) {
  const queryClient = useQueryClient();
  return () => Promise.all([
    queryClient.invalidateQueries({ queryKey: keyCollectionReminderKeys.all }),
    queryClient.invalidateQueries({ queryKey: pmKeys.all }),
    queryClient.invalidateQueries({ queryKey: projectWorkflowKeys.all }),
    queryClient.invalidateQueries({ queryKey: projectDesignRequirementsKeys.all }),
    queryClient.invalidateQueries({ queryKey: materialSelectionKeys.all }),
    queryClient.invalidateQueries({ queryKey: projectReadKeys.all }),
    queryClient.invalidateQueries({ queryKey: designerKeys.all }),
    queryClient.invalidateQueries({ queryKey: adminProjectKeys.all }),
    queryClient.invalidateQueries({ queryKey: clientKeys.projects }),
    queryClient.invalidateQueries({ queryKey: estimateDesignKeys.all }),
    queryClient.invalidateQueries({ queryKey: procurementKeys.all }),
    queryClient.invalidateQueries({ queryKey: projectFinanceKeys.all }),
    ...(includeEstimatePricing ? [
      queryClient.invalidateQueries({ queryKey: leadKeys.all }),
      queryClient.invalidateQueries({ queryKey: estimateWorkflowKeys.reviewQueue }),
      queryClient.invalidateQueries({ queryKey: quotationKeys.all }),
      queryClient.invalidateQueries({ queryKey: ["designer-estimate-resume"] })
    ] : []),
    ...(includeClientPlans || includeEstimatePricing ? [
      queryClient.invalidateQueries({ queryKey: clientKeys.latestVersions }),
      queryClient.invalidateQueries({ queryKey: estimateWorkflowKeys.client })
    ] : [])
  ]);
}
