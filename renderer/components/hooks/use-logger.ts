import { logAtom } from "../../atoms/log-atom";
import log from "electron-log/renderer";
import { useSetAtom } from "jotai";

const MAX_LOG_LINES = 1000;

const useLogger = () => {
  const setLogData = useSetAtom(logAtom);

  const logit = (...args: any) => {
    log.log(...args);

    const data = [...args].join(" ");
    // Keep only the most recent lines. Long batches used to grow this list
    // without limit, slowing the app down until it froze.
    setLogData((prevLogData) => [...prevLogData, data].slice(-MAX_LOG_LINES));
  };

  return logit;
};

export default useLogger;
