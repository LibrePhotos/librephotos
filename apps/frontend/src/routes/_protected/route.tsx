import { AppShell } from "@mantine/core";
import { createFileRoute, Navigate, Outlet } from "@tanstack/react-router";
import React from "react";
import { useIsAuthenticatedQuery, usePendingSetup } from "../../api_client/auth";
import { DesktopAppExtras } from "../../components/desktopapp/DesktopAppExtras";
import { ErrorReportingPrompt } from "../../components/errorReports/ErrorReportingPrompt";
import { LoggedOutHome } from "../../components/gallery/LoggedOutHome";
import { PhotoDriveNotice } from "../../components/libraryfolders/PhotoDriveNotice";
import shellClasses from "../../components/menubars/AppShellChrome.module.css";
import { FooterMenu } from "../../components/menubars/FooterMenu";
import { SideMenuNarrow } from "../../components/menubars/SideMenuNarrow";
import { TopMenu } from "../../components/menubars/TopMenu";
import { LibraryRefresher } from "../../components/preparation/LibraryRefresher";
import { PromptQueueProvider } from "../../components/prompts/PromptQueueProvider";
import { ServerCountPrompt } from "../../components/servercount/ServerCountPrompt";
import { KeyboardShortcuts } from "../../components/shortcuts/KeyboardShortcuts";
import { SpotlightProvider } from "../../components/spotlight";
import { SupportProvider } from "../../components/support/SupportProvider";
import { UploadDropTarget, UploadProgressCard, UploadProvider } from "../../components/upload";
import { WhatsNewProvider } from "../../components/whatsnew/WhatsNewProvider";
import { FOOTER_HEIGHT, LEFT_MENU_WIDTH, TOP_MENU_HEIGHT } from "../../uiConstants";

export const Route = createFileRoute("/_protected")({
  component: AppShellProtected,
});

function AppShellProtected() {
  // A cookie read, known on the first render: the first paint is the app shell or the redirect,
  // never a loading state of its own (#2238).
  const { data: isAuthenticated } = useIsAuthenticatedQuery();
  const { step: pendingSetupStep } = usePendingSetup();
  // Keep the query string too, so the login can return to exactly this view.
  const { pathname, search } = window.location;

  if (!isAuthenticated) {
    // The server's address opens the public gallery when the admin opened it to everyone (#434).
    if (pathname === "/") return <LoggedOutHome redirect={pathname + search} />;
    return <Navigate to="/login" search={{ redirect: pathname + search }} replace />;
  }

  if (pendingSetupStep !== null) return <Navigate to="/login" replace />;

  return (
    <UploadProvider>
      <LibraryRefresher />
      {/* Here, not in __root: its search queries need a session, and login,
          signup and public pages have none (each fired 401s on load). */}
      <SpotlightProvider />
      {/* One dialog of the prompts below at a time, none opening by itself while files upload. */}
      <PromptQueueProvider>
        <DesktopAppExtras />
        {/* Asks an admin once about error reporting (#2938). */}
        <ErrorReportingPrompt />
        <ServerCountPrompt />
        <PhotoDriveNotice />
        {/* The What's new card after an update, and the dialog the account menu opens (#2305). */}
        <WhatsNewProvider>
          {/* The thank-you dialog once the first library is processed, and Rewind around Christmas. */}
          <SupportProvider>
            {/* Files dropped anywhere in the app are uploaded; not on login or public pages. */}
            <UploadDropTarget>
              {/* The g chords and the ? list (#2037); the account menu opens the list too. */}
              <KeyboardShortcuts>
                <AppShell
                  header={{ height: TOP_MENU_HEIGHT }}
                  navbar={{ width: LEFT_MENU_WIDTH, breakpoint: "sm", collapsed: { mobile: true, desktop: false } }}
                  footer={{ height: { base: FOOTER_HEIGHT, sm: 0 } }}
                  transitionDuration={0}
                  classNames={{ header: shellClasses.chrome, navbar: shellClasses.chrome, main: shellClasses.main }}
                >
                  <AppShell.Header>
                    <TopMenu />
                  </AppShell.Header>
                  <AppShell.Navbar>
                    <SideMenuNarrow />
                  </AppShell.Navbar>
                  <AppShell.Main>
                    <div className={shellClasses.content}>
                      <Outlet />
                    </div>
                  </AppShell.Main>
                  {/* The footer is the phone navigation. A 0px footer on desktop still
              drew a 1px border and left its links in the tab order. */}
                  <AppShell.Footer hiddenFrom="sm">
                    <FooterMenu />
                  </AppShell.Footer>
                </AppShell>
              </KeyboardShortcuts>
            </UploadDropTarget>
          </SupportProvider>
        </WhatsNewProvider>
      </PromptQueueProvider>
      <UploadProgressCard />
    </UploadProvider>
  );
}
