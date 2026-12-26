import {useTranslation} from "react-i18next";
import {Button} from "@/components/ui/button";
import {Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger} from "@/components/ui/dialog";
import {DirectoryPanel} from "./Directory";

export function DirectoryEntry({kind}: {kind: "role" | "permission"}) {
  const {t} = useTranslation("globalAccess");
  const label = t(kind === "role" ? "managedRoles" : "managedPermissions");
  return <Dialog>
    <DialogTrigger asChild><Button variant="outline">{label}</Button></DialogTrigger>
    <DialogContent className="max-h-[90dvh] w-[96vw] max-w-5xl overflow-y-auto">
      <DialogHeader><DialogTitle>{label}</DialogTitle></DialogHeader>
      <DirectoryPanel initial={kind === "role" ? "roles" : "permissions"} />
    </DialogContent>
  </Dialog>;
}
