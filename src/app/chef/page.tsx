import type { Metadata } from "next";

import { ChefCreate } from "@/components/chef/chef-create";

export const metadata: Metadata = {
  title: "Форма заполнения меню",
  robots: { index: false, follow: false },
};
export const instant = false;

export default function ChefHomePage() {
  return <ChefCreate />;
}
