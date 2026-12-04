import "../styles/globals.css";
import "@fontsource/bricolage-grotesque/500.css";
import "@fontsource/bricolage-grotesque/600.css";
import "@fontsource/bricolage-grotesque/700.css";
import Head from "next/head";
import { AppProps } from "next/app";
import { Provider } from "jotai";
import "react-tooltip/dist/react-tooltip.css";
import { Toaster } from "@/components/ui/toaster";
import { Tooltip } from "react-tooltip";
import { ThemeApplier } from "@/components/paramount/use-theme";

const MyApp = ({ Component, pageProps }: AppProps) => {
  // Paramount light or dark theme (see ThemeApplier). Older builds stored
  // a different theme choice under "theme", which is ignored now.
  return (
    <>
      <Head>
        <title>Paramount Upscaler | Paramount Digital</title>
      </Head>
      <base href="./" />

      {/* Usage tracking (PostHog) has been removed from this build. */}
      <Provider>
        <ThemeApplier />
        <Component {...pageProps} />
        <Toaster />
        <Tooltip
          className="z-[999] max-w-sm break-words !rounded-[9px] !bg-[#212741] !text-xs !text-white"
          id="tooltip"
        />
      </Provider>
    </>
  );
};

export default MyApp;
