import { useGT } from "gt-react";
import { useState } from "react";

import { overallPrecision, readProfiles, resetCalibration } from "../claudeUsage/calc";
import { AccountsOverview } from "../claudeUsage/QuotaCard";
import { Button } from "../ui/button";

/** Plans, balances and currency of every account, and what the estimates learned. */
export function BillingSection() {
  const gt = useGT();
  const [percent, setPercent] = useState(() => overallPrecision(readProfiles()));
  return (
    <div className="flex flex-col gap-3">
      <div
        data-feature="calibration"
        className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3 text-sm"
      >
        <span role="status">
          {percent === null
            ? gt`Precision: not calibrated yet`
            : gt`Calibrated precision: ${{ percent }} %`}
        </span>
        <Button
          type="button"
          size="xs"
          variant="outline"
          onClick={() => {
            resetCalibration();
            setPercent(null);
          }}
        >
          {gt`Reset the calibration`}
        </Button>
      </div>
      <AccountsOverview />
    </div>
  );
}
