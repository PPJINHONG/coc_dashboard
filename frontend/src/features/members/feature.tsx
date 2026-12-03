import homeLogo from "./home-logo.svg";
import type { FeatureDefinition } from "../../shared/feature";
import MembersPage from "./MembersPage";
import "./members.css";

const feature: FeatureDefinition = {
  id: "members",
  label: "회원정보",
  icon: "users",
  order: 90,
  allowedRoles: ["admin", "user"],
  management: true,
  homeCard: { logo: homeLogo, tone: "teal" },
  description: "회원 목록을 확인하고 계정 정보를 수정하세요.",
  Page: MembersPage,
};
export default feature;
