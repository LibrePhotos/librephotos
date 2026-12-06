import { createFileRoute } from "@tanstack/react-router";
import { OtherDevicesPage } from "../../components/devices/OtherDevicesPage";

export const Route = createFileRoute("/_protected/devices")({
  component: OtherDevicesPage,
});
