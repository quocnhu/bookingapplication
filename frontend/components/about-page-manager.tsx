"use client";

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import {
  Button,
  Card,
  Col,
  Flex,
  Input,
  Row,
  Select,
  Space,
  Spin,
  Switch,
  Tooltip,
  Typography,
  Upload,
} from "antd";
import { message } from "@/lib/antd-message";
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  DeleteOutlined,
  HolderOutlined,
  InfoCircleOutlined,
  PlusOutlined,
  SaveOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import { api, getErrorMessage } from "@/lib/api";
import { useApp } from "@/lib/app-context";

const RichTextEditor = dynamic(() => import("@/components/rich-text-editor"), {
  ssr: false,
  loading: () => (
    <div style={{ display: "flex", justifyContent: "center", padding: 40 }}>
      <Spin />
    </div>
  ),
});

const { Text } = Typography;

type SlideKind = "image" | "certificate";

type AboutSlide = {
  key: string;
  id?: string;
  kind: SlideKind;
  url: string;
  title: string;
  caption: string;
  isActive: boolean;
};

type AboutModule = {
  key: string;
  id?: string;
  icon: string;
  title: string;
  body: string;
  isActive: boolean;
};

type AboutPageContent = {
  tagline: string;
  intro: string;
  bannerUrl: string;
};

const newKey = () => Math.random().toString(36).slice(2);

/** Curated icon set for About modules. Values are emoji so they render
 *  everywhere without bundling an icon font. */
const ICON_OPTIONS = [
  { value: "🧳", label: "🧳 Tour packages" },
  { value: "🎯", label: "🎯 Mission" },
  { value: "⭐", label: "⭐ Why choose us" },
  { value: "📞", label: "📞 Contact" },
  { value: "📍", label: "📍 Location / address" },
  { value: "🗺️", label: "🗺️ Map / itinerary" },
  { value: "🧭", label: "🧭 Explore" },
  { value: "🌏", label: "🌏 International" },
  { value: "🏖️", label: "🏖️ Beach" },
  { value: "🏔️", label: "🏔️ Mountain" },
  { value: "🌿", label: "🌿 Nature" },
  { value: "🐘", label: "🐘 Wildlife" },
  { value: "🏛️", label: "🏛️ Culture" },
  { value: "🛶", label: "🛶 Boat / cruise" },
  { value: "🚴", label: "🚴 Activity" },
  { value: "🧘", label: "🧘 Wellness" },
  { value: "🚌", label: "🚌 Transport" },
  { value: "✈️", label: "✈️ Flights" },
  { value: "🚐", label: "🚐 Transfer" },
  { value: "🏨", label: "🏨 Hotel" },
  { value: "🍜", label: "🍜 Food" },
  { value: "👥", label: "👥 Group travel" },
  { value: "🤝", label: "🤝 Partnership" },
  { value: "🕒", label: "🕒 Time / schedule" },
  { value: "💰", label: "💰 Price / payment" },
  { value: "✅", label: "✅ Included / guarantee" },
  { value: "🛡️", label: "🛡️ Safety / insurance" },
  { value: "🎁", label: "🎁 Promotion / offer" },
  { value: "📷", label: "📷 Photos" },
  { value: "❤️", label: "❤️ Reviews / favourites" },
  { value: "🏆", label: "🏆 Awards" },
  { value: "📋", label: "📋 Policy / terms" },
  { value: "🔔", label: "🔔 Notification" },
  { value: "🎉", label: "🎉 Event / celebration" },
  { value: "✨", label: "✨ Other / highlight" },
];

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <Text strong style={{ display: "block", marginBottom: 6, fontSize: 12 }}>
      {children}
    </Text>
  );
}

function moveItem<T>(items: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction;
  if (target < 0 || target >= items.length) return items;
  const next = [...items];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export default function AboutPageManager() {
  const { hasPermission } = useApp();
  const canManage = hasPermission("about.manage");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [page, setPage] = useState<AboutPageContent>({
    tagline: "",
    intro: "",
    bannerUrl: "",
  });
  const [slides, setSlides] = useState<AboutSlide[]>([]);
  const [modules, setModules] = useState<AboutModule[]>([]);
  const [draggingModuleKey, setDraggingModuleKey] = useState<string | null>(
    null,
  );
  const [dragOverModuleKey, setDragOverModuleKey] = useState<string | null>(
    null,
  );
  const [draggingSlideKey, setDraggingSlideKey] = useState<string | null>(
    null,
  );
  const [dragOverSlideKey, setDragOverSlideKey] = useState<string | null>(
    null,
  );

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/about/all");
      const p = (data?.page ?? {}) as Record<string, unknown>;
      setPage({
        tagline: String(p.tagline ?? ""),
        intro: String(p.intro ?? ""),
        bannerUrl: String(p.bannerUrl ?? ""),
      });
      setSlides(
        (Array.isArray(data?.slides) ? data.slides : []).map(
          (raw: Record<string, unknown>) => ({
            key: String(raw.id),
            id: String(raw.id),
            kind: raw.kind === "certificate" ? "certificate" : "image",
            url: String(raw.url ?? ""),
            title: String(raw.title ?? ""),
            caption: String(raw.caption ?? ""),
            isActive: raw.isActive !== false,
          }),
        ),
      );
      setModules(
        (Array.isArray(data?.modules) ? data.modules : []).map(
          (raw: Record<string, unknown>) => ({
            key: String(raw.id),
            id: String(raw.id),
            icon: String(raw.icon ?? ""),
            title: String(raw.title ?? ""),
            body: String(raw.body ?? ""),
            isActive: raw.isActive !== false,
          }),
        ),
      );
    } catch (e) {
      message.error(getErrorMessage(e, "Failed to load the about page"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (canManage) void load();
  }, [canManage, load]);

  const buildPayload = (overrides?: {
    page?: AboutPageContent;
    slides?: AboutSlide[];
    modules?: AboutModule[];
  }) => {
    const nextPage = overrides?.page ?? page;
    const nextSlides = overrides?.slides ?? slides;
    const nextModules = overrides?.modules ?? modules;
    return {
      page: {
        tagline: nextPage.tagline.trim() || null,
        intro: nextPage.intro || null,
        bannerUrl: nextPage.bannerUrl || null,
      },
      slides: nextSlides.map((slide, index) => ({
        kind: slide.kind,
        url: slide.url || null,
        title: slide.title.trim() || null,
        caption: slide.caption.trim() || null,
        sortOrder: (index + 1) * 10,
        isActive: slide.isActive,
      })),
      modules: nextModules.map((module, index) => ({
        icon: module.icon.trim() || null,
        title: module.title.trim() || "Untitled module",
        body: module.body || null,
        sortOrder: (index + 1) * 10,
        isActive: module.isActive,
      })),
    };
  };

  const persist = async (
    overrides: {
      page?: AboutPageContent;
      slides?: AboutSlide[];
      modules?: AboutModule[];
    },
    successMessage?: string,
  ) => {
    setSaving(true);
    try {
      await api.put("/about", buildPayload(overrides));
      if (successMessage) message.success(successMessage);
      await load();
    } catch (e) {
      message.error(getErrorMessage(e, "Failed to save the about page"));
      await load();
    } finally {
      setSaving(false);
    }
  };

  const save = () => persist({}, "About page saved");

  const uploadImage = async (file: File): Promise<string> => {
    const data = new FormData();
    data.append("file", file);
    const res = await api.post("/about/upload", data);
    const url = res.data?.url;
    if (!url) throw new Error("Upload did not return an image URL");
    return url as string;
  };

  const uploadBanner = async (file: File) => {
    setUploading(true);
    try {
      const url = await uploadImage(file);
      const nextPage = { ...page, bannerUrl: url };
      setPage(nextPage);
      await persist({ page: nextPage }, "Banner updated");
    } catch (e) {
      message.error(getErrorMessage(e, "Failed to upload banner"));
    } finally {
      setUploading(false);
    }
  };

  const removeBanner = async () => {
    const nextPage = { ...page, bannerUrl: "" };
    setPage(nextPage);
    await persist({ page: nextPage }, "Banner removed");
  };

  const removeSlide = async (index: number) => {
    const nextSlides = slides.filter((_, slideIndex) => slideIndex !== index);
    setSlides(nextSlides);
    await persist({ slides: nextSlides }, "Picture removed");
  };

  const uploadPictures = async (file: File) => {
    setUploading(true);
    try {
      const url = await uploadImage(file);
      const title = file.name.replace(/\.[^.]+$/, "");
      setSlides((current) => [
        ...current,
        {
          key: newKey(),
          kind: "image",
          url,
          title,
          caption: "",
          isActive: true,
        },
      ]);
      message.success("Picture added — click Save to publish");
    } catch (e) {
      message.error(getErrorMessage(e, "Failed to upload picture"));
    } finally {
      setUploading(false);
    }
  };

  const patchSlide = (index: number, partial: Partial<AboutSlide>) => {
    setSlides((current) =>
      current.map((slide, slideIndex) =>
        slideIndex === index ? { ...slide, ...partial } : slide,
      ),
    );
  };

  const handleSlideDrop = (targetKey: string) => {
    if (!draggingSlideKey) return;
    setSlides((current) => {
      const from = current.findIndex(
        (slide) => slide.key === draggingSlideKey,
      );
      const to = current.findIndex((slide) => slide.key === targetKey);
      if (from < 0 || to < 0 || from === to) return current;
      const next = [...current];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
    setDraggingSlideKey(null);
    setDragOverSlideKey(null);
  };

  const patchModule = (index: number, partial: Partial<AboutModule>) => {
    setModules((current) =>
      current.map((module, moduleIndex) =>
        moduleIndex === index ? { ...module, ...partial } : module,
      ),
    );
  };

  const handleModuleDrop = (targetKey: string) => {
    if (!draggingModuleKey) return;
    setModules((current) => {
      const from = current.findIndex(
        (module) => module.key === draggingModuleKey,
      );
      const to = current.findIndex((module) => module.key === targetKey);
      if (from < 0 || to < 0 || from === to) return current;
      const next = [...current];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
    setDraggingModuleKey(null);
    setDragOverModuleKey(null);
  };

  if (!canManage) {
    return (
      <Card variant="borderless">
        <Text type="secondary">
          You do not have permission to manage the about page.
        </Text>
      </Card>
    );
  }

  return (
    <div style={{ maxWidth: 1180, margin: "0 auto" }}>
      <Flex justify="space-between" align="center" gap={12} wrap style={{ marginBottom: 16 }}>
        <div>
          <Typography.Title level={4} style={{ margin: 0 }}>
            <Space>
              <InfoCircleOutlined />
              About page
            </Space>
          </Typography.Title>
          <Text type="secondary" style={{ fontSize: 12 }}>
            This is the public /about page: banner, introduction, picture &
            certificate slideshow, and content modules.
          </Text>
        </div>
        <Button
          type="primary"
          size="large"
          icon={<SaveOutlined />}
          loading={saving}
          onClick={() => void save()}
        >
          Save changes
        </Button>
      </Flex>

      <Flex vertical gap={16}>
        <Card
          variant="borderless"
          title="Cover & introduction"
          loading={loading}
        >
          <Flex vertical gap={16}>
            <div>
              <FieldLabel>Cover banner</FieldLabel>
              <Flex align="center" gap={14} wrap>
                <div
                  className="about-admin-cover"
                  style={
                    page.bannerUrl
                      ? { backgroundImage: `url(${page.bannerUrl})` }
                      : undefined
                  }
                >
                  {!page.bannerUrl && (
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      No banner
                    </Text>
                  )}
                </div>
                <Flex vertical gap={6}>
                  <Upload
                    accept="image/*"
                    showUploadList={false}
                    beforeUpload={(file) => {
                      void uploadBanner(file);
                      return false;
                    }}
                  >
                    <Button icon={<UploadOutlined />} loading={uploading}>
                      Upload banner
                    </Button>
                  </Upload>
                  {page.bannerUrl && (
                    <Button
                      type="text"
                      danger
                      size="small"
                      onClick={() => void removeBanner()}
                    >
                      Remove banner
                    </Button>
                  )}
                  <Text type="secondary" style={{ fontSize: 11 }}>
                    Wide landscape image, ideally 1600×500.
                  </Text>
                </Flex>
              </Flex>
            </div>

            <div>
              <FieldLabel>Tagline</FieldLabel>
              <Input
                value={page.tagline}
                placeholder="e.g. Journeys you’ll remember · Since 2012"
                maxLength={200}
                onChange={(event) =>
                  setPage((current) => ({
                    ...current,
                    tagline: event.target.value,
                  }))
                }
              />
            </div>

            <div>
              <FieldLabel>Introduction</FieldLabel>
              <RichTextEditor
                initialHtml={page.intro}
                onChange={(intro) =>
                  setPage((current) => ({ ...current, intro }))
                }
                placeholder="Tell visitors who you are, when you started, and what makes your trips different…"
                minHeight={160}
              />
            </div>
          </Flex>
        </Card>

        <Card
          variant="borderless"
          title="Our pictures & certificates"
          extra={
            <Space wrap>
              <Upload
                accept="image/*"
                multiple
                showUploadList={false}
                beforeUpload={(file) => {
                  void uploadPictures(file);
                  return false;
                }}
              >
                <Button icon={<UploadOutlined />} loading={uploading}>
                  Upload pictures
                </Button>
              </Upload>
            </Space>
          }
        >
          <Text
            type="secondary"
            style={{
              display: "block",
              marginBottom: 14,
              fontSize: 12,
              lineHeight: 1.6,
            }}
          >
            Picture standard: 16:10 landscape, recommended 1920×1200px,
            max 15 MB (JPG / PNG / WebP). Uploads are automatically optimized
            to WebP. Certificate cards use the title and caption below — no
            image upload needed.
          </Text>
          {slides.length === 0 ? (
            <Text type="secondary">
              No slides yet. Upload destination photos or add a certificate.
            </Text>
          ) : (
            <Flex vertical gap={10}>
              {slides.map((slide, index) => (
                <Card
                  key={slide.key}
                  size="small"
                  styles={{ body: { padding: 12 } }}
                  onDragOver={(event) => {
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "move";
                    setDragOverSlideKey(slide.key);
                  }}
                  onDragLeave={() =>
                    setDragOverSlideKey((current) =>
                      current === slide.key ? null : current,
                    )
                  }
                  onDrop={(event) => {
                    event.preventDefault();
                    handleSlideDrop(slide.key);
                  }}
                  style={{
                    opacity:
                      draggingSlideKey === slide.key ? 0.55 : 1,
                    outline:
                      dragOverSlideKey === slide.key
                        ? "2px dashed var(--ant-color-primary)"
                        : undefined,
                    outlineOffset: 2,
                  }}
                >
                  <Flex gap={12} align="flex-start" wrap>
                    <span
                      className="about-drag-handle"
                      draggable
                      onDragStart={(event) => {
                        setDraggingSlideKey(slide.key);
                        event.dataTransfer.effectAllowed = "move";
                      }}
                      onDragEnd={() => {
                        setDraggingSlideKey(null);
                        setDragOverSlideKey(null);
                      }}
                      title="Drag to reorder"
                      aria-label={`Drag ${slide.title || "slide"} to reorder`}
                    >
                      <HolderOutlined />
                    </span>
                    {slide.kind === "image" && slide.url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={slide.url}
                        alt={slide.title || "Slide"}
                        style={{
                          width: 140,
                          height: 88,
                          objectFit: "cover",
                          borderRadius: 8,
                          flexShrink: 0,
                        }}
                      />
                    ) : (
                      <div className="about-admin-certificate">
                        <span>★</span>
                        <small>{slide.kind === "certificate" ? "Certificate" : "Image"}</small>
                      </div>
                    )}

                    <Flex vertical gap={8} style={{ flex: 1, minWidth: 240 }}>
                      <Row gutter={8}>
                        <Col xs={24} sm={10}>
                          <Select
                            style={{ width: "100%" }}
                            value={slide.kind}
                            options={[
                              { value: "image", label: "Picture" },
                              { value: "certificate", label: "Certificate" },
                            ]}
                            onChange={(kind: SlideKind) =>
                              patchSlide(index, { kind })
                            }
                          />
                        </Col>
                        <Col xs={24} sm={14}>
                          <Input
                            value={slide.title}
                            placeholder="Title / certificate name"
                            onChange={(event) =>
                              patchSlide(index, { title: event.target.value })
                            }
                          />
                        </Col>
                      </Row>
                      <Input
                        value={slide.caption}
                        placeholder="Caption (optional)"
                        onChange={(event) =>
                          patchSlide(index, { caption: event.target.value })
                        }
                      />
                      {slide.kind === "image" && !slide.url && (
                        <Upload
                          accept="image/*"
                          showUploadList={false}
                          beforeUpload={(file) => {
                            void (async () => {
                              setUploading(true);
                              try {
                                const url = await uploadImage(file);
                                patchSlide(index, { url });
                                message.success("Picture added");
                              } catch (e) {
                                message.error(
                                  getErrorMessage(e, "Failed to upload picture"),
                                );
                              } finally {
                                setUploading(false);
                              }
                            })();
                            return false;
                          }}
                        >
                          <Button
                            size="small"
                            icon={<UploadOutlined />}
                            loading={uploading}
                          >
                            Upload picture
                          </Button>
                        </Upload>
                      )}
                    </Flex>

                    <Flex vertical gap={6} align="flex-end">
                      <Switch
                        size="small"
                        checked={slide.isActive}
                        checkedChildren="Live"
                        unCheckedChildren="Hidden"
                        onChange={(isActive) =>
                          patchSlide(index, { isActive })
                        }
                      />
                      <Space size={2}>
                        <Tooltip title="Move up">
                          <Button
                            size="small"
                            type="text"
                            icon={<ArrowUpOutlined />}
                            disabled={index === 0}
                            onClick={() => setSlides((current) => moveItem(current, index, -1))}
                          />
                        </Tooltip>
                        <Tooltip title="Move down">
                          <Button
                            size="small"
                            type="text"
                            icon={<ArrowDownOutlined />}
                            disabled={index === slides.length - 1}
                            onClick={() => setSlides((current) => moveItem(current, index, 1))}
                          />
                        </Tooltip>
                        <Button
                          size="small"
                          type="text"
                          danger
                          icon={<DeleteOutlined />}
                          onClick={() => void removeSlide(index)}
                        />
                      </Space>
                    </Flex>
                  </Flex>
                </Card>
              ))}
            </Flex>
          )}
        </Card>

        <Card
          variant="borderless"
          title="About us modules"
          extra={
            <Button
              icon={<PlusOutlined />}
              onClick={() =>
                setModules((current) => [
                  ...current,
                  {
                    key: newKey(),
                    icon: "✨",
                    title: "New module",
                    body: "<p></p>",
                    isActive: true,
                  },
                ])
              }
            >
              Add module
            </Button>
          }
        >
          {modules.length === 0 ? (
            <Text type="secondary">
              {"No modules yet. Add \"What we do\", \"Our mission\", \"Why travelers choose us\", \"Contact us\", or anything you need."}
            </Text>
          ) : (
            <Flex vertical gap={12}>
              {modules.map((module, index) => (
                <Card
                  key={module.key}
                  size="small"
                  styles={{ body: { padding: 14 } }}
                  onDragOver={(event) => {
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "move";
                    setDragOverModuleKey(module.key);
                  }}
                  onDragLeave={() =>
                    setDragOverModuleKey((current) =>
                      current === module.key ? null : current,
                    )
                  }
                  onDrop={(event) => {
                    event.preventDefault();
                    handleModuleDrop(module.key);
                  }}
                  style={{
                    opacity:
                      draggingModuleKey === module.key ? 0.55 : 1,
                    outline:
                      dragOverModuleKey === module.key
                        ? "2px dashed var(--ant-color-primary)"
                        : undefined,
                    outlineOffset: 2,
                  }}
                >
                  <Flex justify="space-between" align="center" gap={10} wrap>
                    <Flex align="center" gap={8} style={{ flex: 1 }}>
                      <span
                        className="about-drag-handle"
                        draggable
                        onDragStart={(event) => {
                          setDraggingModuleKey(module.key);
                          event.dataTransfer.effectAllowed = "move";
                        }}
                        onDragEnd={() => {
                          setDraggingModuleKey(null);
                          setDragOverModuleKey(null);
                        }}
                        title="Drag to reorder"
                        aria-label={`Drag ${module.title || "module"} to reorder`}
                      >
                        <HolderOutlined />
                      </span>
                      <Select
                        value={module.icon || undefined}
                        options={[
                          ...ICON_OPTIONS,
                          ...(module.icon &&
                          !ICON_OPTIONS.some(
                            (option) => option.value === module.icon,
                          )
                            ? [
                                {
                                  value: module.icon,
                                  label: `${module.icon} Custom`,
                                },
                              ]
                            : []),
                        ]}
                        showSearch
                        allowClear
                        optionFilterProp="label"
                        optionLabelProp="value"
                        popupMatchSelectWidth={280}
                        placeholder="Icon"
                        aria-label="Select module icon"
                        style={{ width: 90, flexShrink: 0 }}
                        onChange={(icon) =>
                          patchModule(index, { icon: icon ?? "" })
                        }
                      />
                      <Input
                        value={module.title}
                        placeholder="Module title"
                        onChange={(event) =>
                          patchModule(index, { title: event.target.value })
                        }
                      />
                    </Flex>
                    <Flex align="center" gap={6}>
                      <Switch
                        size="small"
                        checked={module.isActive}
                        checkedChildren="Live"
                        unCheckedChildren="Hidden"
                        onChange={(isActive) =>
                          patchModule(index, { isActive })
                        }
                      />
                      <Tooltip title="Move up">
                        <Button
                          size="small"
                          type="text"
                          icon={<ArrowUpOutlined />}
                          disabled={index === 0}
                          onClick={() =>
                            setModules((current) =>
                              moveItem(current, index, -1),
                            )
                          }
                        />
                      </Tooltip>
                      <Tooltip title="Move down">
                        <Button
                          size="small"
                          type="text"
                          icon={<ArrowDownOutlined />}
                          disabled={index === modules.length - 1}
                          onClick={() =>
                            setModules((current) =>
                              moveItem(current, index, 1),
                            )
                          }
                        />
                      </Tooltip>
                      <Button
                        size="small"
                        type="text"
                        danger
                        icon={<DeleteOutlined />}
                        onClick={() =>
                          setModules((current) =>
                            current.filter(
                              (_, moduleIndex) => moduleIndex !== index,
                            ),
                          )
                        }
                      />
                    </Flex>
                  </Flex>
                  <div style={{ marginTop: 10 }}>
                    <RichTextEditor
                      key={module.key}
                      initialHtml={module.body}
                      onChange={(body) => patchModule(index, { body })}
                      placeholder="Module content…"
                      minHeight={120}
                    />
                  </div>
                </Card>
              ))}
            </Flex>
          )}
        </Card>

        <Flex justify="flex-end">
          <Button
            type="primary"
            size="large"
            icon={<SaveOutlined />}
            loading={saving}
            onClick={() => void save()}
          >
            Save changes
          </Button>
        </Flex>
      </Flex>
    </div>
  );
}
