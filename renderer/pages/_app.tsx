import "../styles/globals.css";
import "@fontsource/sora/300.css";
import "@fontsource/sora/400.css";
import "@fontsource/sora/500.css";
import "@fontsource/sora/600.css";
import "@fontsource/sora/700.css";
import "@fontsource/fraunces/600.css";
import "@fontsource/fraunces/700.css";
import "@fontsource/fraunces/900.css";
import "@fontsource/fraunces/700-italic.css";
import Head from "next/head";
import { AppProps } from "next/app";
import { Provider } from "jotai";
import { useEffect } from "react";
import "react-tooltip/dist/react-tooltip.css";
import { Toaster } from "@/components/ui/toaster";
import { Tooltip } from "react-tooltip";

const MyApp = ({ Component, pageProps }: AppProps) => {
  // Always use the Paramount theme. Older builds stored a theme choice
  // (e.g. the dark "upscayl" theme), which is ignored now.
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", "paramount");
  }, []);

  return (
    <>
      <Head>
        <title>Paramount Upscaler | Paramount Digital</title>
      </Head>
      <base href="./" />

      {/* Usage tracking (PostHog) has been removed from this build. */}
      <Provider>
        <Component {...pageProps} />
        <Toaster />
        <Tooltip
          className="z-[999] max-w-sm break-words !rounded-[9px] !bg-pd-ink !text-xs"
          id="tooltip"
        />
      </Provider>
    </>
  );
};

export default MyApp;
