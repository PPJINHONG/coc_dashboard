import type { FeatureDefinition } from "../../shared/feature";
import MemberProfileEdit from "../members/MemberProfileEdit";
import "./profile.css";

const profile: FeatureDefinition = {
  id: "profile",
  label: "Profile",
  icon: "person",
  order: 1000,
  monthSelection: false,
  management: true,
  hideable: false,
  allowedRoles: ["admin", "user"],
  Page: ({ user, setBusy, setDirty }) => user && (
    <MemberProfileEdit user={user} setBusy={setBusy} setDirty={setDirty} />
  ),
};
export default profile;
