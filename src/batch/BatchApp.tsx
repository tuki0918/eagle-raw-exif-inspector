import BatchFieldTagger from "@/batch/BatchFieldTagger";
import { useBatchHost } from "@/batch/theme";
import ThemeWrapper from "@/components/ThemeWrapper";

const BatchApp = () => {
  const theme = useBatchHost();
  return theme ? (
    <ThemeWrapper theme={theme}>
      <BatchFieldTagger />
    </ThemeWrapper>
  ) : null;
};

export default BatchApp;
