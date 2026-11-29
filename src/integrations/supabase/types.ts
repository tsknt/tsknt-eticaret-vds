export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: { extensions?: Json; operationName?: string; query?: string; variables?: Json };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      abandoned_carts: {
        Row: {
          cart_items: NonNullable<Json>;
          cart_total: number;
          created_at: string;
          customer_email: string | null;
          customer_name: string | null;
          customer_phone: string | null;
          id: string;
          session_id: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          cart_items?: NonNullable<Json>;
          cart_total?: number;
          created_at?: string;
          customer_email?: string | null;
          customer_name?: string | null;
          customer_phone?: string | null;
          id?: string;
          session_id: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          cart_items?: NonNullable<Json>;
          cart_total?: number;
          created_at?: string;
          customer_email?: string | null;
          customer_name?: string | null;
          customer_phone?: string | null;
          id?: string;
          session_id?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      banners: {
        Row: {
          button_text: string | null;
          content: NonNullable<Json>;
          id: string;
          image_url: string | null;
          is_active: boolean;
          link_url: string | null;
          mobile_image_url: string | null;
          section: string;
          sort_order: number;
          subtitle: string | null;
          title: string | null;
        };
        ComputedFields: never;
        Insert: {
          button_text?: string | null;
          content?: NonNullable<Json>;
          id?: string;
          image_url?: string | null;
          is_active?: boolean;
          link_url?: string | null;
          mobile_image_url?: string | null;
          section: string;
          sort_order?: number;
          subtitle?: string | null;
          title?: string | null;
        };
        Update: {
          button_text?: string | null;
          content?: NonNullable<Json>;
          id?: string;
          image_url?: string | null;
          is_active?: boolean;
          link_url?: string | null;
          mobile_image_url?: string | null;
          section?: string;
          sort_order?: number;
          subtitle?: string | null;
          title?: string | null;
        };
        Relationships: [];
      };
      blog_posts: {
        Row: {
          author: string;
          content: string;
          created_at: string;
          excerpt: string;
          id: string;
          image_url: string;
          is_active: boolean;
          published_at: string;
          slug: string;
          sort_order: number;
          tag: string;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          author?: string;
          content?: string;
          created_at?: string;
          excerpt?: string;
          id?: string;
          image_url: string;
          is_active?: boolean;
          published_at?: string;
          slug: string;
          sort_order?: number;
          tag?: string;
          title: string;
        };
        Update: {
          author?: string;
          content?: string;
          created_at?: string;
          excerpt?: string;
          id?: string;
          image_url?: string;
          is_active?: boolean;
          published_at?: string;
          slug?: string;
          sort_order?: number;
          tag?: string;
          title?: string;
        };
        Relationships: [];
      };
      campaign_tiers: {
        Row: {
          campaign_id: string;
          created_at: string;
          discount_percent: number;
          id: string;
          max_quantity: number | null;
          min_quantity: number;
        };
        ComputedFields: never;
        Insert: {
          campaign_id: string;
          created_at?: string;
          discount_percent: number;
          id?: string;
          max_quantity?: number | null;
          min_quantity: number;
        };
        Update: {
          campaign_id?: string;
          created_at?: string;
          discount_percent?: number;
          id?: string;
          max_quantity?: number | null;
          min_quantity?: number;
        };
        Relationships: [
          {
            foreignKeyName: "campaign_tiers_campaign_id_fkey";
            columns: ["campaign_id"];
            isOneToOne: false;
            referencedRelation: "campaigns";
            referencedColumns: ["id"];
          },
        ];
      };
      campaigns: {
        Row: {
          campaign_combination: string;
          campaign_type: string;
          coupon_combination: string;
          created_at: string;
          discount_amount: number | null;
          discount_percent: number | null;
          ends_at: string | null;
          gift_product_id: string | null;
          gift_trigger: string | null;
          id: string;
          is_active: boolean;
          min_cart_amount: number | null;
          min_quantity: number | null;
          name: string;
          pay_quantity: number | null;
          payment_method: string | null;
          starts_at: string | null;
          target_brand: string | null;
          target_category_id: string | null;
          target_product_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          campaign_combination?: string;
          campaign_type: string;
          coupon_combination?: string;
          created_at?: string;
          discount_amount?: number | null;
          discount_percent?: number | null;
          ends_at?: string | null;
          gift_product_id?: string | null;
          gift_trigger?: string | null;
          id?: string;
          is_active?: boolean;
          min_cart_amount?: number | null;
          min_quantity?: number | null;
          name: string;
          pay_quantity?: number | null;
          payment_method?: string | null;
          starts_at?: string | null;
          target_brand?: string | null;
          target_category_id?: string | null;
          target_product_id?: string | null;
        };
        Update: {
          campaign_combination?: string;
          campaign_type?: string;
          coupon_combination?: string;
          created_at?: string;
          discount_amount?: number | null;
          discount_percent?: number | null;
          ends_at?: string | null;
          gift_product_id?: string | null;
          gift_trigger?: string | null;
          id?: string;
          is_active?: boolean;
          min_cart_amount?: number | null;
          min_quantity?: number | null;
          name?: string;
          pay_quantity?: number | null;
          payment_method?: string | null;
          starts_at?: string | null;
          target_brand?: string | null;
          target_category_id?: string | null;
          target_product_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "campaigns_gift_product_id_fkey";
            columns: ["gift_product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "campaigns_target_category_id_fkey";
            columns: ["target_category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "campaigns_target_product_id_fkey";
            columns: ["target_product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      categories: {
        Row: {
          id: string;
          image_url: string | null;
          is_active: boolean;
          name: string;
          parent_id: string | null;
          slug: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          image_url?: string | null;
          is_active?: boolean;
          name: string;
          parent_id?: string | null;
          slug: string;
          sort_order?: number;
        };
        Update: {
          id?: string;
          image_url?: string | null;
          is_active?: boolean;
          name?: string;
          parent_id?: string | null;
          slug?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "categories_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
        ];
      };
      contact_messages: {
        Row: {
          created_at: string;
          email: string;
          id: string;
          is_read: boolean;
          message: string;
          name: string;
          phone: string | null;
          subject: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email: string;
          id?: string;
          is_read?: boolean;
          message: string;
          name: string;
          phone?: string | null;
          subject?: string | null;
        };
        Update: {
          created_at?: string;
          email?: string;
          id?: string;
          is_read?: boolean;
          message?: string;
          name?: string;
          phone?: string | null;
          subject?: string | null;
        };
        Relationships: [];
      };
      coupons: {
        Row: {
          code: string;
          discount_type: string;
          discount_value: number;
          expires_at: string | null;
          id: string;
          is_active: boolean;
          min_order_amount: number;
          usage_limit: number | null;
          used_count: number;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          discount_type: string;
          discount_value: number;
          expires_at?: string | null;
          id?: string;
          is_active?: boolean;
          min_order_amount?: number;
          usage_limit?: number | null;
          used_count?: number;
        };
        Update: {
          code?: string;
          discount_type?: string;
          discount_value?: number;
          expires_at?: string | null;
          id?: string;
          is_active?: boolean;
          min_order_amount?: number;
          usage_limit?: number | null;
          used_count?: number;
        };
        Relationships: [];
      };
      customer_addresses: {
        Row: {
          address_line: string;
          city: string;
          company_name: string | null;
          created_at: string;
          district: string;
          full_name: string;
          id: string;
          invoice_type: string;
          is_default: boolean;
          phone: string;
          tax_number: string | null;
          tax_office: string | null;
          title: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          address_line: string;
          city: string;
          company_name?: string | null;
          created_at?: string;
          district?: string;
          full_name: string;
          id?: string;
          invoice_type?: string;
          is_default?: boolean;
          phone: string;
          tax_number?: string | null;
          tax_office?: string | null;
          title?: string;
          user_id?: string;
        };
        Update: {
          address_line?: string;
          city?: string;
          company_name?: string | null;
          created_at?: string;
          district?: string;
          full_name?: string;
          id?: string;
          invoice_type?: string;
          is_default?: boolean;
          phone?: string;
          tax_number?: string | null;
          tax_office?: string | null;
          title?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      email_logs: {
        Row: {
          created_at: string | null;
          error_message: string | null;
          id: string;
          provider: string | null;
          status: string;
          subject: string;
          template: string;
          to_address: string;
          updated_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string | null;
          error_message?: string | null;
          id?: string;
          provider?: string | null;
          status?: string;
          subject: string;
          template: string;
          to_address: string;
          updated_at?: string | null;
        };
        Update: {
          created_at?: string | null;
          error_message?: string | null;
          id?: string;
          provider?: string | null;
          status?: string;
          subject?: string;
          template?: string;
          to_address?: string;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      navigation_menus: {
        Row: {
          badge_text: string | null;
          created_at: string;
          id: string;
          image_url: string | null;
          is_active: boolean;
          menu_location: string;
          parent_id: string | null;
          sort_order: number;
          title: string;
          url: string;
        };
        ComputedFields: never;
        Insert: {
          badge_text?: string | null;
          created_at?: string;
          id?: string;
          image_url?: string | null;
          is_active?: boolean;
          menu_location: string;
          parent_id?: string | null;
          sort_order?: number;
          title: string;
          url?: string;
        };
        Update: {
          badge_text?: string | null;
          created_at?: string;
          id?: string;
          image_url?: string | null;
          is_active?: boolean;
          menu_location?: string;
          parent_id?: string | null;
          sort_order?: number;
          title?: string;
          url?: string;
        };
        Relationships: [
          {
            foreignKeyName: "navigation_menus_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "navigation_menus";
            referencedColumns: ["id"];
          },
        ];
      };
      newsletter_subscribers: {
        Row: {
          created_at: string;
          email: string;
          id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email: string;
          id?: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          id?: string;
        };
        Relationships: [];
      };
      order_items: {
        Row: {
          created_at: string;
          id: string;
          image_url: string | null;
          order_id: string;
          product_id: string | null;
          quantity: number;
          title: string;
          unit_price: number;
          variant_id: string | null;
          variant_label: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          image_url?: string | null;
          order_id: string;
          product_id?: string | null;
          quantity: number;
          title: string;
          unit_price: number;
          variant_id?: string | null;
          variant_label?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          image_url?: string | null;
          order_id?: string;
          product_id?: string | null;
          quantity?: number;
          title?: string;
          unit_price?: number;
          variant_id?: string | null;
          variant_label?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_items_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      orders: {
        Row: {
          barcode_url: string | null;
          campaign_discount: number;
          campaign_name: string | null;
          cargo_company: string | null;
          city: string | null;
          company_name: string | null;
          coupon_code: string | null;
          created_at: string;
          customer_email: string | null;
          customer_name: string;
          customer_phone: string | null;
          discount_amount: number;
          id: string;
          invoice_type: string;
          legal_consent_at: string | null;
          legal_consent_ip: string | null;
          note: string | null;
          order_number: string;
          payment_link: string | null;
          payment_method: string;
          payment_provider: string | null;
          payment_status: string;
          payment_token: string | null;
          shipping_address: string | null;
          shipping_amount: number;
          status: string;
          subtotal: number;
          tax_number: string | null;
          tax_office: string | null;
          total_amount: number;
          tracking_number: string | null;
          updated_at: string;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          barcode_url?: string | null;
          campaign_discount?: number;
          campaign_name?: string | null;
          cargo_company?: string | null;
          city?: string | null;
          company_name?: string | null;
          coupon_code?: string | null;
          created_at?: string;
          customer_email?: string | null;
          customer_name: string;
          customer_phone?: string | null;
          discount_amount?: number;
          id?: string;
          invoice_type?: string;
          legal_consent_at?: string | null;
          legal_consent_ip?: string | null;
          note?: string | null;
          order_number?: string;
          payment_link?: string | null;
          payment_method?: string;
          payment_provider?: string | null;
          payment_status?: string;
          payment_token?: string | null;
          shipping_address?: string | null;
          shipping_amount?: number;
          status?: string;
          subtotal?: number;
          tax_number?: string | null;
          tax_office?: string | null;
          total_amount?: number;
          tracking_number?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          barcode_url?: string | null;
          campaign_discount?: number;
          campaign_name?: string | null;
          cargo_company?: string | null;
          city?: string | null;
          company_name?: string | null;
          coupon_code?: string | null;
          created_at?: string;
          customer_email?: string | null;
          customer_name?: string;
          customer_phone?: string | null;
          discount_amount?: number;
          id?: string;
          invoice_type?: string;
          legal_consent_at?: string | null;
          legal_consent_ip?: string | null;
          note?: string | null;
          order_number?: string;
          payment_link?: string | null;
          payment_method?: string;
          payment_provider?: string | null;
          payment_status?: string;
          payment_token?: string | null;
          shipping_address?: string | null;
          shipping_amount?: number;
          status?: string;
          subtotal?: number;
          tax_number?: string | null;
          tax_office?: string | null;
          total_amount?: number;
          tracking_number?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "orders_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      pages: {
        Row: {
          content: string;
          created_at: string;
          id: string;
          is_published: boolean;
          slug: string;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          content?: string;
          created_at?: string;
          id?: string;
          is_published?: boolean;
          slug: string;
          title: string;
          updated_at?: string;
        };
        Update: {
          content?: string;
          created_at?: string;
          id?: string;
          is_published?: boolean;
          slug?: string;
          title?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      payment_provider_settings: {
        Row: {
          is_3d_required: boolean;
          is_test_mode: boolean;
          merchant_id: string;
          merchant_key: string;
          merchant_salt: string;
          provider: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          is_3d_required?: boolean;
          is_test_mode?: boolean;
          merchant_id?: string;
          merchant_key?: string;
          merchant_salt?: string;
          provider: string;
          updated_at?: string;
        };
        Update: {
          is_3d_required?: boolean;
          is_test_mode?: boolean;
          merchant_id?: string;
          merchant_key?: string;
          merchant_salt?: string;
          provider?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      pricing_rules: {
        Row: {
          category_id: string | null;
          cost_max: number | null;
          cost_min: number | null;
          created_at: string;
          fixed_markup: number;
          id: string;
          is_active: boolean;
          markup_percent: number;
          name: string;
          priority: number;
          supplier_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          category_id?: string | null;
          cost_max?: number | null;
          cost_min?: number | null;
          created_at?: string;
          fixed_markup?: number;
          id?: string;
          is_active?: boolean;
          markup_percent?: number;
          name: string;
          priority?: number;
          supplier_id?: string | null;
        };
        Update: {
          category_id?: string | null;
          cost_max?: number | null;
          cost_min?: number | null;
          created_at?: string;
          fixed_markup?: number;
          id?: string;
          is_active?: boolean;
          markup_percent?: number;
          name?: string;
          priority?: number;
          supplier_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "pricing_rules_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pricing_rules_supplier_id_fkey";
            columns: ["supplier_id"];
            isOneToOne: false;
            referencedRelation: "suppliers";
            referencedColumns: ["id"];
          },
        ];
      };
      product_costs: {
        Row: {
          cost_price: number;
          product_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          cost_price?: number;
          product_id: string;
          updated_at?: string;
        };
        Update: {
          cost_price?: number;
          product_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_costs_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: true;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      product_images: {
        Row: {
          id: string;
          image_url: string;
          product_id: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          image_url: string;
          product_id: string;
          sort_order?: number;
        };
        Update: {
          id?: string;
          image_url?: string;
          product_id?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "product_images_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      product_spec_filters: {
        Row: {
          is_visible: boolean;
          label: string;
          spec_key: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          is_visible?: boolean;
          label: string;
          spec_key: string;
          updated_at?: string;
        };
        Update: {
          is_visible?: boolean;
          label?: string;
          spec_key?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      product_variants: {
        Row: {
          color_hex: string | null;
          color_name: string | null;
          id: string;
          price_override: number | null;
          product_id: string;
          size: string | null;
          sku: string | null;
          stock_quantity: number;
        };
        ComputedFields: never;
        Insert: {
          color_hex?: string | null;
          color_name?: string | null;
          id?: string;
          price_override?: number | null;
          product_id: string;
          size?: string | null;
          sku?: string | null;
          stock_quantity?: number;
        };
        Update: {
          color_hex?: string | null;
          color_name?: string | null;
          id?: string;
          price_override?: number | null;
          product_id?: string;
          size?: string | null;
          sku?: string | null;
          stock_quantity?: number;
        };
        Relationships: [
          {
            foreignKeyName: "product_variants_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      products: {
        Row: {
          base_price: number;
          brand: string | null;
          category_id: string | null;
          compare_at_price: number | null;
          created_at: string;
          description: string | null;
          gender: string | null;
          has_variants: boolean;
          id: string;
          is_active: boolean;
          is_featured: boolean;
          metal: string | null;
          option_label: string;
          sku: string | null;
          slug: string;
          specifications: NonNullable<Json>;
          stock_quantity: number;
          tags: string[];
          title: string;
        };
        ComputedFields: never;
        Insert: {
          base_price?: number;
          brand?: string | null;
          category_id?: string | null;
          compare_at_price?: number | null;
          created_at?: string;
          description?: string | null;
          gender?: string | null;
          has_variants?: boolean;
          id?: string;
          is_active?: boolean;
          is_featured?: boolean;
          metal?: string | null;
          option_label?: string;
          sku?: string | null;
          slug: string;
          specifications?: NonNullable<Json>;
          stock_quantity?: number;
          tags?: string[];
          title: string;
        };
        Update: {
          base_price?: number;
          brand?: string | null;
          category_id?: string | null;
          compare_at_price?: number | null;
          created_at?: string;
          description?: string | null;
          gender?: string | null;
          has_variants?: boolean;
          id?: string;
          is_active?: boolean;
          is_featured?: boolean;
          metal?: string | null;
          option_label?: string;
          sku?: string | null;
          slug?: string;
          specifications?: NonNullable<Json>;
          stock_quantity?: number;
          tags?: string[];
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          full_name: string | null;
          id: string;
          phone: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          full_name?: string | null;
          id: string;
          phone?: string | null;
        };
        Update: {
          created_at?: string;
          full_name?: string | null;
          id?: string;
          phone?: string | null;
        };
        Relationships: [];
      };
      shipping_carriers: {
        Row: {
          api_code: string;
          code: string;
          fixed_fee: number;
          free_shipping_threshold: number;
          is_active: boolean;
          is_default: boolean;
          name: string;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          api_code?: string;
          code: string;
          fixed_fee?: number;
          free_shipping_threshold?: number;
          is_active?: boolean;
          is_default?: boolean;
          name: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          api_code?: string;
          code?: string;
          fixed_fee?: number;
          free_shipping_threshold?: number;
          is_active?: boolean;
          is_default?: boolean;
          name?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      store_settings: {
        Row: {
          announcement_text: string | null;
          bank_accounts: NonNullable<Json>;
          cod_enabled: boolean;
          contact_email: string | null;
          contact_phone: string | null;
          currency: string;
          email_from_address: string | null;
          email_from_name: string | null;
          email_provider: string | null;
          favicon_url: string | null;
          free_shipping_threshold: number;
          ga4_measurement_id: string | null;
          geliver_api_token: string | null;
          geliver_sender_address_id: string | null;
          geliver_specific_carrier: string | null;
          geliver_strategy: string;
          homepage_config: NonNullable<Json>;
          homepage_sections: Json | null;
          id: string;
          logo_height: number;
          logo_url: string | null;
          marketing_from_address: string | null;
          meta_capi_access_token: string | null;
          meta_pixel_id: string | null;
          meta_test_event_code: string | null;
          payment_provider: string;
          payment_test_mode: boolean;
          paytr_link_description: string;
          paytr_link_enabled: boolean;
          resend_api_key: string | null;
          sender_address: string | null;
          shipping_fee: number;
          show_product_sku: boolean;
          smtp_host: string | null;
          smtp_pass: string | null;
          smtp_port: number | null;
          smtp_secure: boolean | null;
          smtp_user: string | null;
          store_name: string;
          theme_config: NonNullable<Json>;
          transfer_enabled: boolean;
          whatsapp_floating_enabled: boolean;
          whatsapp_greeting: string;
          whatsapp_phone: string | null;
          whatsapp_position: string;
          whatsapp_product_button_enabled: boolean;
        };
        ComputedFields: never;
        Insert: {
          announcement_text?: string | null;
          bank_accounts?: NonNullable<Json>;
          cod_enabled?: boolean;
          contact_email?: string | null;
          contact_phone?: string | null;
          currency?: string;
          email_from_address?: string | null;
          email_from_name?: string | null;
          email_provider?: string | null;
          favicon_url?: string | null;
          free_shipping_threshold?: number;
          ga4_measurement_id?: string | null;
          geliver_api_token?: string | null;
          geliver_sender_address_id?: string | null;
          geliver_specific_carrier?: string | null;
          geliver_strategy?: string;
          homepage_config?: NonNullable<Json>;
          homepage_sections?: Json | null;
          id?: string;
          logo_height?: number;
          logo_url?: string | null;
          marketing_from_address?: string | null;
          meta_capi_access_token?: string | null;
          meta_pixel_id?: string | null;
          meta_test_event_code?: string | null;
          payment_provider?: string;
          payment_test_mode?: boolean;
          paytr_link_description?: string;
          paytr_link_enabled?: boolean;
          resend_api_key?: string | null;
          sender_address?: string | null;
          shipping_fee?: number;
          show_product_sku?: boolean;
          smtp_host?: string | null;
          smtp_pass?: string | null;
          smtp_port?: number | null;
          smtp_secure?: boolean | null;
          smtp_user?: string | null;
          store_name?: string;
          theme_config?: NonNullable<Json>;
          transfer_enabled?: boolean;
          whatsapp_floating_enabled?: boolean;
          whatsapp_greeting?: string;
          whatsapp_phone?: string | null;
          whatsapp_position?: string;
          whatsapp_product_button_enabled?: boolean;
        };
        Update: {
          announcement_text?: string | null;
          bank_accounts?: NonNullable<Json>;
          cod_enabled?: boolean;
          contact_email?: string | null;
          contact_phone?: string | null;
          currency?: string;
          email_from_address?: string | null;
          email_from_name?: string | null;
          email_provider?: string | null;
          favicon_url?: string | null;
          free_shipping_threshold?: number;
          ga4_measurement_id?: string | null;
          geliver_api_token?: string | null;
          geliver_sender_address_id?: string | null;
          geliver_specific_carrier?: string | null;
          geliver_strategy?: string;
          homepage_config?: NonNullable<Json>;
          homepage_sections?: Json | null;
          id?: string;
          logo_height?: number;
          logo_url?: string | null;
          marketing_from_address?: string | null;
          meta_capi_access_token?: string | null;
          meta_pixel_id?: string | null;
          meta_test_event_code?: string | null;
          payment_provider?: string;
          payment_test_mode?: boolean;
          paytr_link_description?: string;
          paytr_link_enabled?: boolean;
          resend_api_key?: string | null;
          sender_address?: string | null;
          shipping_fee?: number;
          show_product_sku?: boolean;
          smtp_host?: string | null;
          smtp_pass?: string | null;
          smtp_port?: number | null;
          smtp_secure?: boolean | null;
          smtp_user?: string | null;
          store_name?: string;
          theme_config?: NonNullable<Json>;
          transfer_enabled?: boolean;
          whatsapp_floating_enabled?: boolean;
          whatsapp_greeting?: string;
          whatsapp_phone?: string | null;
          whatsapp_position?: string;
          whatsapp_product_button_enabled?: boolean;
        };
        Relationships: [];
      };
      supplier_product_links: {
        Row: {
          external_sku: string;
          last_seen_at: string;
          product_id: string;
          supplier_id: string;
        };
        ComputedFields: never;
        Insert: {
          external_sku: string;
          last_seen_at?: string;
          product_id: string;
          supplier_id: string;
        };
        Update: {
          external_sku?: string;
          last_seen_at?: string;
          product_id?: string;
          supplier_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "supplier_product_links_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: true;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "supplier_product_links_supplier_id_fkey";
            columns: ["supplier_id"];
            isOneToOne: false;
            referencedRelation: "suppliers";
            referencedColumns: ["id"];
          },
        ];
      };
      suppliers: {
        Row: {
          created_at: string;
          default_markup_fixed: number;
          default_markup_percent: number;
          feed_url: string;
          id: string;
          is_active: boolean;
          items_path: string;
          last_sync_message: string | null;
          last_sync_status: string | null;
          last_synced_at: string | null;
          mapping: NonNullable<Json>;
          name: string;
          updated_at: string;
          vat_percent: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          default_markup_fixed?: number;
          default_markup_percent?: number;
          feed_url: string;
          id?: string;
          is_active?: boolean;
          items_path?: string;
          last_sync_message?: string | null;
          last_sync_status?: string | null;
          last_synced_at?: string | null;
          mapping?: NonNullable<Json>;
          name: string;
          updated_at?: string;
          vat_percent?: number;
        };
        Update: {
          created_at?: string;
          default_markup_fixed?: number;
          default_markup_percent?: number;
          feed_url?: string;
          id?: string;
          is_active?: boolean;
          items_path?: string;
          last_sync_message?: string | null;
          last_sync_status?: string | null;
          last_synced_at?: string | null;
          mapping?: NonNullable<Json>;
          name?: string;
          updated_at?: string;
          vat_percent?: number;
        };
        Relationships: [];
      };
      user_roles: {
        Row: {
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [];
      };
      wishlists: {
        Row: {
          created_at: string;
          id: string;
          product_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          product_id: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          product_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "wishlists_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      admin_customers: {
        Args: Record<PropertyKey, never>;
        Returns: {
          created_at: string;
          email: string;
          full_name: string;
          id: string;
          order_count: number;
          phone: string;
          revenue: number;
        }[];
      };
      admin_dashboard_metrics: { Args: Record<PropertyKey, never>; Returns: Json };
      calculate_cart_discounts: {
        Args: { _code?: string; _items: Json; _payment_method?: string };
        Returns: Json;
      };
      calculate_cart_discounts_internal: {
        Args: { _code: string; _items: Json; _lock_coupon: boolean; _payment_method: string };
        Returns: Json;
      };
      campaign_discount_for: {
        Args: { _campaign_id: string; _items: Json; _payment_method: string };
        Returns: number;
      };
      campaign_gifts_internal: {
        Args: { _items: Json };
        Returns: {
          campaign_id: string;
          campaign_name: string;
          image_url: string;
          product_id: string;
          title: string;
        }[];
      };
      campaign_targets_item: {
        Args: {
          _brand: string;
          _c: Omit<
            Database["public"]["Tables"]["campaigns"]["Row"],
            Database["public"]["Tables"]["campaigns"]["ComputedFields"]
          >;
          _category_id: string;
          _product_id: string;
        };
        Returns: boolean;
      };
      cart_gifts: { Args: { _items: Json }; Returns: Json };
      coupon_discount: {
        Args: { _code: string; _lock?: boolean; _subtotal: number };
        Returns: {
          code: string;
          coupon_id: string;
          discount: number;
        }[];
      };
      grant_admin_by_email: { Args: { _email: string }; Returns: undefined };
      has_role: {
        Args: { _role: Database["public"]["Enums"]["app_role"]; _user_id: string };
        Returns: boolean;
      };
      manage_order: {
        Args: {
          _cargo_company: string;
          _order_id: string;
          _payment_link: string;
          _payment_status: string;
          _status: string;
          _tracking_number: string;
        };
        Returns: undefined;
      };
      normalized_cart_items: {
        Args: { _items: Json };
        Returns: {
          brand: string;
          category_id: string;
          product_id: string;
          quantity: number;
          title: string;
          unit_price: number;
          variant_id: string;
        }[];
      };
      place_order: { Args: { _customer: Json; _items: Json }; Returns: Json };
      set_admin_role: { Args: { _make_admin: boolean; _user_id: string }; Returns: undefined };
      set_user_role: {
        Args: {
          _enabled: boolean;
          _role: Database["public"]["Enums"]["app_role"];
          _user_id: string;
        };
        Returns: undefined;
      };
      track_abandoned_cart: {
        Args: { _customer: Json; _items: Json; _session_id: string };
        Returns: Json;
      };
      track_order: { Args: { _email: string; _order_number: string }; Returns: Json };
      update_homepage_sections: { Args: { _sections: Json }; Returns: undefined };
      validate_coupon: { Args: { _code: string; _items: Json }; Returns: Json };
    };
    Enums: {
      app_role: "admin" | "customer" | "order_manager" | "catalog_editor";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      app_role: ["admin", "customer", "order_manager", "catalog_editor"],
    },
  },
} as const;
