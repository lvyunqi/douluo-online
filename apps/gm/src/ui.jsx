import {useId, useState} from "react";
import {Button, Chip, Drawer, DrawerBody, DrawerContent, DrawerFooter, DrawerHeader, Input, Spinner, Textarea} from "@heroui/react";
import {ArrowLeft, ArrowRight, Inbox, Search, TriangleAlert} from "lucide-react";
import {number} from "./data";

export const field = {variant: "bordered", radius: "sm", labelPlacement: "outside"};
export const button = {radius: "sm", size: "sm"};

export function ErrorLine({children}) {
  return <p className="error-line" role="alert"><TriangleAlert size={16} /> {children}</p>;
}

export function State({resource, children}) {
  if (resource.loading) return <div className="feedback"><Spinner size="sm" label="正在读取数据" /></div>;
  if (resource.error) return <div className="feedback"><ErrorLine>{resource.error}</ErrorLine>
    <Button {...button} variant="bordered" onPress={resource.retry}>重试</Button></div>;
  return children(resource.data);
}

export function Empty({title = "没有找到记录", children}) {
  return <div className="feedback empty"><Inbox size={23} /><strong>{title}</strong>{children && <span>{children}</span>}</div>;
}

export function PageHeading({title, children, action}) {
  return <div className="page-heading"><div><h1>{title}</h1>{children && <p>{children}</p>}</div>{action}</div>;
}

export function SearchBox({value, onChange, label}) {
  return <Input {...field} className="search" aria-label={label} placeholder={label}
    startContent={<Search size={17} />} value={value} isClearable onClear={() => onChange("")}
    maxLength={80} onValueChange={onChange} />;
}

export function Filter({label, value, options, onChange}) {
  return <select className="filter" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
    {Object.entries(options).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
  </select>;
}

export function Pager({list, total}) {
  const start = list.page * 20;
  return <div className="pagination">
    <span>{total ? number.format(start + 1) + "–" + number.format(Math.min(start + 20, total)) : "0"} 条，共 {number.format(total)} 条</span>
    <div className="row-actions">
      <Button {...button} isIconOnly variant="bordered" aria-label="上一页" isDisabled={!list.page} onPress={() => list.setPage(list.page - 1)}><ArrowLeft size={15} /></Button>
      <Button {...button} isIconOnly variant="bordered" aria-label="下一页" isDisabled={start + 20 >= total} onPress={() => list.setPage(list.page + 1)}><ArrowRight size={15} /></Button>
    </div>
  </div>;
}

export function Status({player}) {
  const color = player.awakened ? "success" : player.registered ? "warning" : "default";
  return <Chip size="sm" variant="flat" color={color}>{player.awakened ? "已觉醒" : player.registered ? "待觉醒" : "游客"}</Chip>;
}

export function DataTable({label, columns, children}) {
  return <div className="table-scroll"><table aria-label={label}>
    <thead><tr>{columns.map((column, index) => <th key={index} scope="col">{column || <span className="sr-only">操作</span>}</th>)}</tr></thead>
    <tbody>{children}</tbody>
  </table></div>;
}

export function SidePanel({onClose, title, children, footer, busy = false}) {
  return <Drawer isOpen onOpenChange={(open) => {if (!open && !busy) onClose();}}
    placement="right" size="lg" radius="none" isDismissable={!busy} isKeyboardDismissDisabled={busy}
    classNames={{base: "side-panel", header: "side-title", body: "side-body", footer: "side-footer"}}>
    <DrawerContent>
      <DrawerHeader>{title}</DrawerHeader>
      <DrawerBody>{children}</DrawerBody>
      {footer && <DrawerFooter>{footer}</DrawerFooter>}
    </DrawerContent>
  </Drawer>;
}

export function EditPanel({onClose, title, submitLabel = "保存", onSubmit, children, danger, disabled}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const form = useId();
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await onSubmit();
      onClose();
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }
  return <SidePanel onClose={onClose} title={title} busy={busy} footer={<>
    <Button {...button} variant="light" isDisabled={busy} onPress={onClose}>取消</Button>
    <Button {...button} color={danger ? "danger" : "primary"} type="submit" form={form}
      isLoading={busy} isDisabled={disabled}>{submitLabel}</Button>
  </>}>
    <form className="editor-form" id={form} onSubmit={submit}>{children}{error && <ErrorLine>{error}</ErrorLine>}</form>
  </SidePanel>;
}

export function Reason({value, onChange}) {
  return <Textarea {...field} label="操作原因" placeholder="例如：工单编号、测试目标或调整依据"
    isRequired value={value} onValueChange={onChange} maxLength={280} minRows={2} />;
}
